# Prueba de instalación en limpio (Windows): instala el .exe NSIS en silencio, comprueba la
# asociación .estudio, arranca la app con un proyecto, verifica instancia única y registra
# el estado de la firma. Se ejecuta en el runner de CI (VM limpia).
$ErrorActionPreference = "Stop"
$installer = Get-ChildItem -Recurse "apps/desktop/src-tauri/target" -Filter "*-setup.exe" | Select-Object -First 1
if (-not $installer) { throw "No se encontró el instalador NSIS" }
Write-Host "Instalador: $($installer.FullName)"
Write-Host "--- Firma del instalador (esperado NotSigned sin certificado) ---"
(Get-AuthenticodeSignature $installer.FullName) | Format-List Status, StatusMessage, SignerCertificate

Start-Process -FilePath $installer.FullName -ArgumentList "/S" -Wait
$exe = Get-ChildItem -Recurse "$env:LOCALAPPDATA\Estudio Creativo", "$env:ProgramFiles\Estudio Creativo" -Filter "estudio-creativo.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { throw "La app no quedó instalada" }
Write-Host "Instalada en: $($exe.FullName)"

$assoc = @("HKCU:\Software\Classes\.estudio", "HKLM:\Software\Classes\.estudio") | Where-Object { Test-Path $_ }
if (-not $assoc) { throw "No se registró la asociación .estudio" }
Write-Host "Asociación .estudio: $assoc"

$dir = Join-Path $env:RUNNER_TEMP "estudio-smoke"
New-Item -ItemType Directory -Force $dir | Out-Null
'{"smoke":true}' | Set-Content "$dir\uno.estudio"
'{"smoke":true}' | Set-Content "$dir\dos.estudio"

$p = Start-Process -FilePath $exe.FullName -ArgumentList "`"$dir\uno.estudio`"" -PassThru
Start-Sleep -Seconds 12
if ($p.HasExited) { throw "La app se cerró al arrancar (código $($p.ExitCode))" }
Write-Host "La app arrancó con un .estudio y sigue en ejecución"

# Segunda instancia: debe entregar el archivo a la primera y terminar.
$p2 = Start-Process -FilePath $exe.FullName -ArgumentList "`"$dir\dos.estudio`"" -PassThru
Start-Sleep -Seconds 8
$running = @(Get-Process -Name "estudio-creativo" -ErrorAction SilentlyContinue)
Write-Host "Procesos estudio-creativo: $($running.Count)"
if ($p2 -and -not $p2.HasExited) { Write-Host "La segunda instancia aún no terminó" }
$first = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
if (-not $first) { throw "La primera instancia murió al abrir la segunda" }
$main = $running | Where-Object { $_.MainWindowHandle -ne 0 }
if (@($main).Count -gt 1) { throw "Hay más de una ventana principal: no hay instancia única" }
Write-Host "--- Firma del ejecutable instalado ---"
(Get-AuthenticodeSignature $exe.FullName) | Format-List Status, StatusMessage
Stop-Process -Name "estudio-creativo" -Force -ErrorAction SilentlyContinue
Write-Host "OK"
