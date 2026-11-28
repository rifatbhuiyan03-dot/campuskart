$content = Get-Content 'index.html'
$lines = $content | Select-String -Pattern 'id="[^"]*Modal[^"]*"'
foreach ($l in $lines) {
    Write-Output "$($l.LineNumber): $($l.Line.Trim())"
}
