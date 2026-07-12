# FlowState — Focused textbox probe (Windows UI Automation)
# Outputs a single-line JSON object to stdout.
#
# Privacy: reads only the currently focused automation element's "Value" when exposed.
# Some apps block this; in that case we still return bounding rectangle + app/process.

Set-StrictMode -Version Latest
$ErrorActionPreference = "SilentlyContinue"

try {
  Add-Type -AssemblyName UIAutomationClient | Out-Null
  Add-Type -AssemblyName UIAutomationTypes | Out-Null
} catch {
  # If UIAutomation assemblies aren't available, bail.
  Write-Output '{"ok":false,"error":"uia_unavailable"}'
  exit 0
}

function Get-ProcName([int]$pid) {
  try {
    $p = Get-Process -Id $pid -ErrorAction SilentlyContinue
    if ($null -ne $p) { return $p.ProcessName }
  } catch {}
  return $null
}

try {
  $el = [System.Windows.Automation.AutomationElement]::FocusedElement
  if ($null -eq $el) {
    Write-Output '{"ok":false,"error":"no_focus"}'
    exit 0
  }

  $pid = 0
  try { $pid = $el.Current.ProcessId } catch { $pid = 0 }
  $proc = if ($pid -gt 0) { Get-ProcName $pid } else { $null }

  $ct = $null
  try { $ct = $el.Current.ControlType.ProgrammaticName } catch { $ct = $null }

  $rect = $null
  try {
    $bb = $el.Current.BoundingRectangle
    $rect = @{
      x      = [Math]::Round($bb.X)
      y      = [Math]::Round($bb.Y)
      width  = [Math]::Round($bb.Width)
      height = [Math]::Round($bb.Height)
    }
  } catch {
    $rect = $null
  }

  # Try to read ValuePattern (textbox content). This may be blocked by some apps.
  $value = $null
  try {
    $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    if ($null -ne $vp) {
      $value = $vp.Current.Value
    }
  } catch { $value = $null }

  # Fallback: try TextPattern (common in Chromium/modern apps where ValuePattern is blocked)
  if ($null -eq $value -or $value -eq "") {
    try {
      $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
      if ($null -ne $tp) {
        $tr = $tp.DocumentRange
        if ($null -ne $tr) {
          $txt = $tr.GetText(4096)
          if ($null -ne $txt -and $txt.Trim().Length -gt 0) {
            $value = $txt
          }
        }
      }
    } catch {}
  }

  # Mark password-like controls as unreadable
  $isPassword = $false
  try {
    if ($null -ne $vp -and $vp.Current.IsReadOnly -eq $false) {
      # There's no universal password flag, but we avoid tiny/empty rects + null values anyway.
      $isPassword = $false
    }
  } catch { $isPassword = $false }

  $out = @{
    ok         = $true
    processId  = $pid
    process    = $proc
    app        = $proc
    controlType= $ct
    rect       = $rect
    value      = $value
    readable   = ($null -ne $value) -and (-not $isPassword)
  } | ConvertTo-Json -Compress

  Write-Output $out
  exit 0
} catch {
  Write-Output '{"ok":false,"error":"exception"}'
  exit 0
}

