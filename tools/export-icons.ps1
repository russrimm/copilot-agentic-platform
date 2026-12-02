<#
  Exports every product/brand icon (picture shape) from the deck as a transparent PNG.
  The deck is sensitivity-label protected, so it must be opened through PowerPoint.
  The file is copied and opened read-only, untitled and without a window; nothing is saved back.

  Usage: .\export-icons.ps1 -Src "C:\path\to\deck.pptx" -OutDir ".\build\icons-raw"
  Output: <ShapeName>.png per picture plus manifest.json (slide, shape name, alt text, original size).
#>
param(
    [Parameter(Mandatory = $true)][string]$Src,
    [Parameter(Mandatory = $true)][string]$OutDir,
    [double]$SmallWidthPt = 96,
    [double]$LayerWidthPt = 144
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$copy = Join-Path ([IO.Path]::GetTempPath()) ("deck-copy-{0}.pptx" -f [guid]::NewGuid().ToString('N'))
Copy-Item -LiteralPath $Src -Destination $copy -Force

$ppt = $null
$startedByUs = $false
try { $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch { }
if (-not $ppt) { $ppt = New-Object -ComObject PowerPoint.Application; $startedByUs = $true }

# ReadOnly, Untitled, WithWindow=false
$pres = $ppt.Presentations.Open($copy, -1, -1, 0)
$manifest = @()
try {
    foreach ($slide in $pres.Slides) {
        foreach ($sh in $slide.Shapes) {
            if ([int]$sh.Type -ne 13) { continue }
            if ($sh.Height -lt 5) { continue }
            $alt = [string]$sh.AlternativeText
            if ($alt -eq 'Microsoft logo') { continue }
            [double]$ow = $sh.Width
            [double]$oh = $sh.Height
            [double]$ol = $sh.Left
            [double]$ot = $sh.Top
            [double]$target = if ($ow -gt 60) { $LayerWidthPt } else { $SmallWidthPt }
            $file = Join-Path $OutDir ("s{0}-{1}.png" -f $slide.SlideIndex, ($sh.Name -replace '\s', ''))
            try {
                $sh.LockAspectRatio = -1
                $sh.Width = [single]$target
                $sh.Export($file, 2)
                $sh.Width = [single]$ow
                $sh.Height = [single]$oh
                $sh.Left = [single]$ol
                $sh.Top = [single]$ot
            } catch {
                throw ("Shape {0} on slide {1}: {2}" -f $sh.Name, $slide.SlideIndex, $_.Exception.Message)
            }
            $manifest += [ordered]@{
                slide = $slide.SlideIndex
                shape = $sh.Name
                file  = (Split-Path $file -Leaf)
                alt   = $alt
                left  = [math]::Round($ol, 1)
                top   = [math]::Round($ot, 1)
                width = [math]::Round($ow, 1)
            }
        }
    }
    $pres.Saved = -1
}
finally {
    $pres.Close()
    if ($startedByUs) { $ppt.Quit() }
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pres)
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($ppt)
    Remove-Item -LiteralPath $copy -Force -ErrorAction SilentlyContinue
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $OutDir 'manifest.json') -Encoding UTF8
"Exported $($manifest.Count) icons to $OutDir"
