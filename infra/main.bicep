// SPCam · Infraestructura Azure (Bicep)
// Un grupo de recursos por entorno. Despliegue: ver infra/README.md.
// La región es un PARÁMETRO: al migrar a la cuenta institucional solo cambia el .bicepparam.
targetScope = 'resourceGroup'

// ───────────── Parámetros ─────────────
@description('Región de Storage, Function, Application Insights y Log Analytics.')
param location string = resourceGroup().location

@description('Región del SQL Server. Separada porque la oferta gratuita no estaba disponible en Spain Central.')
param sqlLocation string = location

@minLength(2)
@maxLength(8)
param proyecto string = 'spcam'

@allowed([
  'dev'
  'preprod'
  'prod'
])
param entorno string = 'dev'

@description('Dev: true. Versión institucional: false (el Storage de datos solo admite Entra ID / identidad administrada).')
param permitirClaveCompartida bool = true

@description('Días de recuperación de blobs y contenedores borrados (soft delete).')
@minValue(1)
@maxValue(365)
param diasRecuperacionBlobs int = 7

@description('Correo del administrador Entra del SQL Server. Se pasa por variable de entorno, no se guarda en el repo.')
param sqlAdminLogin string

@description('Object ID de ese administrador en Entra.')
param sqlAdminObjectId string

@description('Client ID del registro de app de Entra (se crea a mano; Bicep no lo crea).')
param entraClientId string

@description('Orígenes web permitidos por CORS en la Function (solo origen, sin ruta).')
param origenesPermitidos array = [
  'https://geomapas.github.io'
  'http://localhost:5173'
]

@description('Usar la oferta gratuita de Azure SQL Database (AutoPause al agotar el límite mensual: no cobra).')
param usarOfertaGratuitaSql bool = true

@description('Dev: permite que servicios de Azure (la Function) lleguen al SQL por IP. En la versión institucional, sustituir por red privada.')
param permitirServiciosAzureEnSql bool = true

// ───────────── Nombres y etiquetas ─────────────
var sufijo = '${proyecto}-${entorno}'
var nombreStorageDatos = toLower('st${proyecto}${entorno}')
var nombreStorageHost = toLower('rg${proyecto}${entorno}${take(uniqueString(resourceGroup().id), 4)}')
var nombreFunction = 'func-${sufijo}'
var etiquetas = {
  proyecto: proyecto
  entorno: entorno
}
var rolBlobDataContributor = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
var rolTableDataContributor = '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'

// ───────────── Observabilidad ─────────────
// El workspace va DENTRO de este grupo: borrar el grupo lo elimina todo.
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${sufijo}'
  location: location
  tags: etiquetas
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
  }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${sufijo}'
  location: location
  kind: 'web'
  tags: etiquetas
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
  }
}

// ───────────── Storage de datos (capas, fotos, tracks) ─────────────
resource datos 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: nombreStorageDatos
  location: location
  tags: etiquetas
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    accessTier: 'Hot'
    isHnsEnabled: false
    allowBlobPublicAccess: false
    allowSharedKeyAccess: permitirClaveCompartida
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource blobDatos 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: datos
  name: 'default'
  properties: {
    deleteRetentionPolicy: {
      enabled: true
      days: diasRecuperacionBlobs
    }
    containerDeleteRetentionPolicy: {
      enabled: true
      days: diasRecuperacionBlobs
    }
  }
}

// capas: tematicas/ y proyecto/ · fotos: {id_muestreo}/ · tracks: {id_track}.gpx
resource contenedores 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = [for nombre in [ 'capas', 'fotos', 'tracks' ]: {
  parent: blobDatos
  name: nombre
  properties: {
    publicAccess: 'None'
  }
}]

// Tabla con la última posición de cada técnico (una fila por técnico, sin histórico):
// PartitionKey = 'tecnicos', RowKey = correo del técnico.
resource tablasDatos 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: datos
  name: 'default'
}

resource tablaPosiciones 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tablasDatos
  name: 'posiciones'
}

// ───────────── Storage del host de la Function ─────────────
// Aparte del de datos: la Function en plan Consumo (Windows) necesita clave compartida para su
// recurso de archivos, así que el de DATOS puede tenerla desactivada y este no.
resource host 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: nombreStorageHost
  location: location
  tags: etiquetas
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

// ───────────── Function App (API) ─────────────
resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'asp-${sufijo}'
  location: location
  tags: etiquetas
  kind: 'functionapp'
  sku: {
    name: 'Y1'
    tier: 'Dynamic'
  }
  properties: {
    reserved: false
  }
}

resource funcion 'Microsoft.Web/sites@2023-12-01' = {
  name: nombreFunction
  location: location
  tags: etiquetas
  kind: 'functionapp'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      cors: {
        allowedOrigins: origenesPermitidos
      }
      appSettings: [
        { name: 'FUNCTIONS_EXTENSION_VERSION', value: '~4' }
        { name: 'FUNCTIONS_WORKER_RUNTIME', value: 'node' }
        { name: 'WEBSITE_NODE_DEFAULT_VERSION', value: '~24' }
        { name: 'AzureWebJobsStorage', value: 'DefaultEndpointsProtocol=https;AccountName=${host.name};EndpointSuffix=${environment().suffixes.storage};AccountKey=${host.listKeys().keys[0].value}' }
        { name: 'WEBSITE_CONTENTAZUREFILECONNECTIONSTRING', value: 'DefaultEndpointsProtocol=https;AccountName=${host.name};EndpointSuffix=${environment().suffixes.storage};AccountKey=${host.listKeys().keys[0].value}' }
        { name: 'WEBSITE_CONTENTSHARE', value: toLower(nombreFunction) }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
        // Configuración de la aplicación (sin secretos: se accede con identidad administrada)
        { name: 'ENTORNO', value: entorno }
        { name: 'STORAGE_ACCOUNT_NAME', value: datos.name }
        { name: 'SQL_SERVER', value: sql.properties.fullyQualifiedDomainName }
        { name: 'SQL_DATABASE', value: bd.name }
        { name: 'ENTRA_TENANT_ID', value: subscription().tenantId }
        { name: 'ENTRA_CLIENT_ID', value: entraClientId }
      ]
    }
  }
}

// Autenticación básica desactivada (el despliegue se hará con OIDC de GitHub)
resource scm 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2023-12-01' = {
  parent: funcion
  name: 'scm'
  properties: {
    allow: false
  }
}

resource ftp 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2023-12-01' = {
  parent: funcion
  name: 'ftp'
  properties: {
    allow: false
  }
}

// La Function accede a blobs con su identidad administrada (sin claves)
resource rolBlobFuncion 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: datos
  name: guid(datos.id, funcion.id, rolBlobDataContributor)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', rolBlobDataContributor)
    principalId: funcion.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// ...y a la tabla de posiciones
resource rolTablaFuncion 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: datos
  name: guid(datos.id, funcion.id, rolTableDataContributor)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', rolTableDataContributor)
    principalId: funcion.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// ───────────── SQL Server + base de datos ─────────────
// Solo autenticación Entra ID (sin usuario/contraseña SQL). El acceso de la Function a las tablas
// se concede con db/900_permisos_funcion.sql.
resource sql 'Microsoft.Sql/servers@2024-05-01-preview' = {
  name: 'sql-${sufijo}'
  location: sqlLocation
  tags: etiquetas
  properties: {
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    administrators: {
      administratorType: 'ActiveDirectory'
      principalType: 'User'
      login: sqlAdminLogin
      sid: sqlAdminObjectId
      tenantId: subscription().tenantId
      azureADOnlyAuthentication: true
    }
  }
}

resource bd 'Microsoft.Sql/servers/databases@2024-05-01-preview' = {
  parent: sql
  name: sufijo
  location: sqlLocation
  tags: etiquetas
  sku: {
    name: 'GP_S_Gen5_2'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 2
  }
  properties: {
    collation: 'SQL_Latin1_General_CP1_CI_AS'
    maxSizeBytes: 34359738368
    autoPauseDelay: 60
    minCapacity: json('0.5')
    zoneRedundant: false
    requestedBackupStorageRedundancy: 'Local'
    useFreeLimit: usarOfertaGratuitaSql
    freeLimitExhaustionBehavior: 'AutoPause'
  }
}

resource reglaServiciosAzure 'Microsoft.Sql/servers/firewallRules@2024-05-01-preview' = if (permitirServiciosAzureEnSql) {
  parent: sql
  name: 'AllowAllWindowsAzureIps'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

// ───────────── Salidas (sin secretos) ─────────────
output functionNombre string = funcion.name
output functionUrl string = 'https://${funcion.properties.defaultHostName}'
output storageDatos string = datos.name
output sqlServidor string = sql.properties.fullyQualifiedDomainName
output sqlBaseDatos string = bd.name
