param([Parameter(Mandatory)][string]$Title)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$dialog = [System.Windows.Forms.FolderBrowserDialog]::new()
# Consume the hidden process startup state before showing the native dialog.
$owner = [System.Windows.Forms.Form]::new()
try {
    $owner.ShowInTaskbar = $false
    $owner.Opacity = 0
    $owner.TopMost = $true
    $owner.Show()
    $dialog.Description = "Workspace Launcher - $Title"
    $dialog.UseDescriptionForTitle = $true
    $dialog.AutoUpgradeEnabled = $true
    if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
        [Console]::WriteLine($dialog.SelectedPath)
    }
} finally {
    $dialog.Dispose()
    $owner.Dispose()
}
