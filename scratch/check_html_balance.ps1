$content = Get-Content 'index.html' -Raw

$divOpen = [regex]::Matches($content, '<div[\s>]').Count
$divClose = [regex]::Matches($content, '</div>').Count
Write-Output "div: open=$divOpen, close=$divClose"

$formOpen = [regex]::Matches($content, '<form[\s>]').Count
$formClose = [regex]::Matches($content, '</form>').Count
Write-Output "form: open=$formOpen, close=$formClose"

$buttonOpen = [regex]::Matches($content, '<button[\s>]').Count
$buttonClose = [regex]::Matches($content, '</button>').Count
Write-Output "button: open=$buttonOpen, close=$buttonClose"
