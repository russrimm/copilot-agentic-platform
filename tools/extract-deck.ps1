<#
  Extracts the structure of the (sensitivity-label protected) deck through PowerPoint COM.
  The file is copied and opened read-only, untitled and without a window; nothing is saved back.

  Usage: .\extract-deck.ps1 -Src "C:\path\to\deck.pptx" -OutJson ".\build\deck-dump.json"
  Output JSON: per slide, every shape (type, geometry, fill, line, text, font size, alt text).
#>
param(
    [Parameter(Mandatory = $true)][string]$Src,
    [Parameter(Mandatory = $true)][string]$OutJson
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutJson) | Out-Null
$copy = Join-Path ([IO.Path]::GetTempPath()) ("deck-copy-{0}.pptx" -f [guid]::NewGuid().ToString('N'))
Copy-Item -LiteralPath $Src -Destination $copy -Force

function To-Hex($rgb) {
    $r = $rgb -band 0xFF; $g = ($rgb -shr 8) -band 0xFF; $b = ($rgb -shr 16) -band 0xFF
    return ('#{0:X2}{1:X2}{2:X2}' -f $r, $g, $b)
}

function Dump-Shape($s) {
    $o = [ordered]@{
        name   = $s.Name
        type   = [int]$s.Type
        left   = [math]::Round($s.Left, 1)
        top    = [math]::Round($s.Top, 1)
        width  = [math]::Round($s.Width, 1)
        height = [math]::Round($s.Height, 1)
    }
    try { if ($s.AlternativeText) { $o.alt = $s.AlternativeText } } catch { }
    try { if ($s.Fill.Visible -eq -1) { $o.fill = To-Hex $s.Fill.ForeColor.RGB } } catch { }
    try { if ($s.Line.Visible -eq -1) { $o.line = To-Hex $s.Line.ForeColor.RGB } } catch { }
    try {
        if ($s.HasTextFrame -eq -1 -and $s.TextFrame.HasText -eq -1) {
            $tr = $s.TextFrame.TextRange
            $o.text = $tr.Text
            $o.fontSize = $tr.Font.Size
            $o.bold = [int]$tr.Font.Bold
            $o.fontColor = To-Hex $tr.Font.Color.RGB
        }
    } catch { }
    return $o
}

$ppt = $null
$startedByUs = $false
try { $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch { }
if (-not $ppt) { $ppt = New-Object -ComObject PowerPoint.Application; $startedByUs = $true }
$pres = $ppt.Presentations.Open($copy, -1, -1, 0)
try {
    $result = [ordered]@{
        slideWidth  = $pres.PageSetup.SlideWidth
        slideHeight = $pres.PageSetup.SlideHeight
        slideCount  = $pres.Slides.Count
        slides      = @()
    }
    foreach ($slide in $pres.Slides) {
        $sd = [ordered]@{ index = $slide.SlideIndex; layout = $slide.CustomLayout.Name; shapes = @() }
        foreach ($sh in $slide.Shapes) { $sd.shapes += Dump-Shape $sh }
        $result.slides += $sd
    }
    $pres.Saved = -1
    $result | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $OutJson -Encoding UTF8
    "Dumped $($pres.Slides.Count) slides to $OutJson"
}
finally {
    $pres.Close()
    if ($startedByUs) { $ppt.Quit() }
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pres)
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($ppt)
    Remove-Item -LiteralPath $copy -Force -ErrorAction SilentlyContinue
}
