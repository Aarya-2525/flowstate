# FlowState — Focused textbox probe (Windows UI Automation)
#
# Modes:
#   (default)          one probe, one JSON line to stdout, exit
#   -Loop -IntervalMs  persistent: probe every IntervalMs, emit JSON line
#                      only when the focused value/element changed
#
# Privacy: reads only the currently focused automation element's value when
# exposed. Password controls are never read. Some apps block UIA reads; then
# we still return bounding rectangle + process name.

param(
  [switch]$Loop,
  [int]$IntervalMs = 350
)

$ErrorActionPreference = "SilentlyContinue"

try {
  Add-Type -AssemblyName UIAutomationClient | Out-Null
  Add-Type -AssemblyName UIAutomationTypes | Out-Null
} catch {
  Write-Output '{"ok":false,"error":"uia_unavailable"}'
  exit 0
}

# Foreground window title via user32 (element tree walk is slow/unreliable)
try {
  Add-Type -Namespace FS -Name Win32 -MemberDefinition @"
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder sb, int max);
"@ | Out-Null
} catch {}

function Get-ForegroundTitle {
  try {
    $h = [FS.Win32]::GetForegroundWindow()
    $sb = New-Object System.Text.StringBuilder 512
    [void][FS.Win32]::GetWindowText($h, $sb, 512)
    return $sb.ToString()
  } catch { return $null }
}

function Get-ProcName([int]$procId) {
  try {
    $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($null -ne $p) { return $p.ProcessName }
  } catch {}
  return $null
}

# Control types that are genuine text-entry surfaces. Reading anything else
# (panes, lists, buttons) produces noise like URLs or menu labels.
$TEXT_CONTROL_TYPES = @(
  "ControlType.Edit",
  "ControlType.Document",
  "ControlType.ComboBox"
)

function Probe-Focused {
  try {
    $el = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ($null -eq $el) { return '{"ok":false,"error":"no_focus"}' }

    $procId = 0
    try { $procId = $el.Current.ProcessId } catch { $procId = 0 }
    $proc = $null
    if ($procId -gt 0) { $proc = Get-ProcName $procId }

    $ct = $null
    try { $ct = $el.Current.ControlType.ProgrammaticName } catch { $ct = $null }

    # Never read password controls
    $isPassword = $false
    try { $isPassword = [bool]$el.Current.IsPassword } catch { $isPassword = $false }

    # Element name — used only to filter nav chrome (address bars etc).
    # SECURITY: some frameworks (WinForms) mirror the textbox CONTENT into
    # Name. Never emit Name for password controls, and cap its length.
    $elName = $null
    if (-not $isPassword) {
      try {
        $elName = $el.Current.Name
        if ($null -ne $elName -and $elName.Length -gt 64) { $elName = $elName.Substring(0, 64) }
      } catch { $elName = $null }
    }

    # Only text-entry controls are candidates for value reads
    $isTextControl = ($null -ne $ct) -and ($TEXT_CONTROL_TYPES -contains $ct)

    $rect = $null
    try {
      $bb = $el.Current.BoundingRectangle
      if (-not [double]::IsInfinity($bb.X)) {
        $rect = @{
          x      = [Math]::Round($bb.X)
          y      = [Math]::Round($bb.Y)
          width  = [Math]::Round($bb.Width)
          height = [Math]::Round($bb.Height)
        }
      }
    } catch { $rect = $null }

    $value = $null
    if ((-not $isPassword) -and $isTextControl) {
      # ValuePattern (classic textboxes; skip read-only fields)
      try {
        $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        if ($null -ne $vp -and (-not $vp.Current.IsReadOnly)) { $value = $vp.Current.Value }
      } catch { $value = $null }

      # TextPattern fallback (Chromium / Electron / modern apps)
      if ($null -eq $value -or $value -eq "") {
        try {
          $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
          if ($null -ne $tp) {
            $tr = $tp.DocumentRange
            if ($null -ne $tr) {
              $txt = $tr.GetText(4096)
              if ($null -ne $txt -and $txt.Trim().Length -gt 0) { $value = $txt }
            }
          }
        } catch {}
      }
    }

    return (@{
      ok          = $true
      processId   = $procId
      process     = $proc
      app         = $proc
      controlType = $ct
      name        = $elName
      title       = (Get-ForegroundTitle)
      rect        = $rect
      value       = $value
      readable    = ($null -ne $value) -and (-not $isPassword) -and $isTextControl
    } | ConvertTo-Json -Compress)
  } catch {
    return '{"ok":false,"error":"exception"}'
  }
}

if (-not $Loop) {
  Write-Output (Probe-Focused)
  exit 0
}

# ── Persistent loop mode ──────────────────────────────────────────────────────
# Emit only when something meaningful changed, to keep stdout traffic low.
$lastEmit = ""
while ($true) {
  $json = Probe-Focused
  if ($json -ne $lastEmit) {
    $lastEmit = $json
    Write-Output $json
    # Flush so Node receives lines immediately
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds $IntervalMs
}
