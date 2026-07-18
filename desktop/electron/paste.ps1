# FlowState — paste helper (Windows)
# -FilePath given + file exists → put the real file on the clipboard
#   (CF_HDROP, like Ctrl+C in Explorer), so Ctrl+V ATTACHES the file in
#   apps that accept pasted files (Outlook, WhatsApp, Slack, Teams, Explorer).
# Otherwise leaves the clipboard untouched (caller already set text).
# Then sends Ctrl+V to the foreground window.

param(
  [string]$FilePath = ""
)

$ErrorActionPreference = "SilentlyContinue"

try {
  Add-Type -AssemblyName System.Windows.Forms | Out-Null

  if ($FilePath -and (Test-Path -LiteralPath $FilePath)) {
    $files = New-Object System.Collections.Specialized.StringCollection
    [void]$files.Add((Resolve-Path -LiteralPath $FilePath).Path)
    [System.Windows.Forms.Clipboard]::SetFileDropList($files)
    Start-Sleep -Milliseconds 120
  }

  [System.Windows.Forms.SendKeys]::SendWait("^v")
  exit 0
} catch {
  exit 1
}
