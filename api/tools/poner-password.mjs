// Genera la sentencia SQL que pone la contraseña a un usuario (para el primer superusuario, antes de poder entrar en la web).
// Uso (en Cloud Shell o en cualquier equipo con Node):   node poner-password.mjs correo@ejemplo.com
// La contraseña se escribe sin que se vea, no se guarda en ningún sitio y solo se imprime su HUELLA.
import { randomBytes, scrypt } from 'node:crypto';

const correo = (process.argv[2] ?? '').trim().toLowerCase();
if (!correo.includes('@')) {
  console.error('Uso: node poner-password.mjs correo@ejemplo.com');
  process.exit(1);
}

function pedirClave(texto) {
  return new Promise((ok) => {
    process.stdout.write(texto);
    const entrada = process.stdin;
    entrada.setRawMode?.(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    let clave = '';
    entrada.on('data', function alLeer(c) {
      for (const ch of c) {
        if (ch === '\n' || ch === '\r' || ch === '\u0004') {
          entrada.setRawMode?.(false);
          entrada.pause();
          entrada.off('data', alLeer);
          process.stdout.write('\n');
          return ok(clave);
        }
        if (ch === '\u0003') process.exit(1);
        if (ch === '\u007f' || ch === '\b') clave = clave.slice(0, -1);
        else clave += ch;
      }
    });
  });
}

const clave = await pedirClave('Contraseña (mínimo 10 caracteres): ');
if (clave.length < 10 || clave.length > 200) {
  console.error('La contraseña debe tener entre 10 y 200 caracteres.');
  process.exit(1);
}
if ((await pedirClave('Repítela: ')) !== clave) {
  console.error('No coinciden.');
  process.exit(1);
}

// Mismos parámetros que api/src/auth/password.ts
const N = 16384, R = 8, P = 1, LARGO = 64;
const sal = randomBytes(16);
const huella = await new Promise((ok, ko) =>
  scrypt(clave.normalize('NFKC'), sal, LARGO, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? ko(e) : ok(k))),
);
const texto = `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${huella.toString('base64')}`;
console.log('\nEjecuta esto en la base de datos (Query editor de Azure SQL):\n');
console.log(`UPDATE dbo.usuarios SET password_hash = N'${texto}', intentos_fallidos = 0, bloqueado_hasta = NULL WHERE email = N'${correo.replace(/'/g, "''")}';`);
