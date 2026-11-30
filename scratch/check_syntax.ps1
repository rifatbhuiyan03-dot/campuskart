$c = Get-Content 'js/ocr-scanner.js' -Raw

$openC = ([regex]::Matches($c, '\{')).Count
$closeC = ([regex]::Matches($c, '\}')).Count
Write-Output "Raw curly: open=$openC, close=$closeC"

$openS = ([regex]::Matches($c, '\[')).Count
$closeS = ([regex]::Matches($c, '\]')).Count
Write-Output "Raw square: open=$openS, close=$closeS"

$openP = ([regex]::Matches($c, '\(')).Count
$closeP = ([regex]::Matches($c, '\)')).Count
Write-Output "Raw paren: open=$openP, close=$closeP"
