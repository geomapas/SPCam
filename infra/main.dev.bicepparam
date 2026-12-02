using './main.bicep'

// Los valores personales llegan por variables de entorno (ver .env.example): el repo queda limpio.
param entorno = 'dev'
param location = 'spaincentral'
param sqlLocation = 'francecentral'

param sqlAdminLogin = readEnvironmentVariable('SPCAM_SQL_ADMIN_LOGIN')
param sqlAdminObjectId = readEnvironmentVariable('SPCAM_SQL_ADMIN_OBJECT_ID')
param entraClientId = readEnvironmentVariable('SPCAM_ENTRA_CLIENT_ID')

param origenesPermitidos = [
  'https://geomapas.github.io'
  'http://localhost:5173'
]
