param (
    [string]$filePath = "js/app.js"
)

$content = Get-Content $filePath -Raw
$len = $content.Length
$curly = 0
$square = 0
$paren = 0
$inSingle = $false
$inDouble = $false
$inBacktick = $false
$inLineComment = $false
$inBlockComment = $false
$line = 1
$col = 0

for ($i = 0; $i -lt $len; $i++) {
    $c = $content[$i]
    $next = if ($i + 1 -lt $len) { $content[$i+1] } else { '' }
    $prev = if ($i -gt 0) { $content[$i-1] } else { '' }
    $col++

    if ($c -eq "`n") {
        $line++
        $col = 0
        if ($inLineComment) { $inLineComment = $false }
        continue
    }

    if ($inLineComment) { continue }
    if ($inBlockComment) {
        if ($c -eq '*' -and $next -eq '/') {
            $inBlockComment = $false
            $i++
            $col++
        }
        continue
    }

    if ($inSingle) {
        if ($c -eq "'" -and $prev -ne "\") { $inSingle = $false }
        continue
    }
    if ($inDouble) {
        if ($c -eq '"' -and $prev -ne "\") { $inDouble = $false }
        continue
    }
    if ($inBacktick) {
        if ($c -eq '`' -and $prev -ne "\") { $inBacktick = $false }
        continue
    }

    # Not in string or comment
    if ($c -eq '/' -and $next -eq '/') {
        $inLineComment = $true
        $i++
        $col++
        continue
    }
    if ($c -eq '/' -and $next -eq '*') {
        $inBlockComment = $true
        $i++
        $col++
        continue
    }

    if ($c -eq "'") { $inSingle = $true; continue }
    if ($c -eq '"') { $inDouble = $true; continue }
    if ($c -eq '`') { $inBacktick = $true; continue }

    if ($c -eq '{') { $curly++ }
    elseif ($c -eq '}') { 
        $curly--
        if ($curly -lt 0) { Write-Host "Negative curly at line $line, col $col" }
    }
    elseif ($c -eq '[') { $square++ }
    elseif ($c -eq ']') { 
        $square--
        if ($square -lt 0) { Write-Host "Negative square at line $line, col $col" }
    }
    elseif ($c -eq '(') { $paren++ }
    elseif ($c -eq ')') { 
        $paren--
        if ($paren -lt 0) { Write-Host "Negative paren at line $line, col $col" }
    }
}

Write-Host "$filePath Final: curly=$curly, square=$square, paren=$paren"
