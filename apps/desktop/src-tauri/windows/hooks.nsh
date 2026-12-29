; El agente arranca estudio-mcp.exe y puede seguir abierto al actualizar o desinstalar: se cierra para que
; Windows permita reemplazar el archivo. El agente lo vuelve a arrancar solo la próxima vez.
!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /F /IM estudio-mcp.exe'
  Pop $0
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /IM estudio-mcp.exe'
  Pop $0
!macroend
