' forge-tray.vbs: start the Forge tray icon with no window at all.
' Arguments are passed on to forge-tray.ps1 (-Open, -AtLogon).
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
args = ""
For Each a In WScript.Arguments
  args = args & " " & a
Next
cmd = "powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File """ & here & "\forge-tray.ps1""" & args
CreateObject("WScript.Shell").Run cmd, 0, False
