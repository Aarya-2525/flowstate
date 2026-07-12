# FlowState — paste helper (Windows)
# Sends Ctrl+V to the currently active window.

Set-StrictMode -Version Latest
$ErrorActionPreference = "SilentlyContinue"

try {
  Add-Type -AssemblyName System.Windows.Forms | Out-Null
  [System.Windows.Forms.SendKeys]::SendWait("^v")
  exit 0
} catch {
  exit 0
}

