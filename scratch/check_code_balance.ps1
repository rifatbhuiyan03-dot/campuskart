param([string]$FilePath = 'js/ocr-scanner.js')
$content = Get-Content $FilePath -Raw

# Simple JS lexer to verify bracket balance outside strings/regex/comments
$curly = 0
$square = 0
$paren = 0

$len = $content.Length
$i = 0
$line = 1
$col = 1

while ($i -lt $len) {
    $ch = $content[$i]
    if ($ch -eq "`n") { $line++; $col = 1; $i++; continue }
    
    # Line comment
    if ($ch -eq '/' -and $i + 1 -lt $len -and $content[$i+1] -eq '/') {
        $i += 2
        while ($i -lt $len -and $content[$i] -ne "`n") { $i++ }
        continue
    }
    
    # Block comment
    if ($ch -eq '/' -and $i + 1 -lt $len -and $content[$i+1] -eq '*') {
        $i += 2
        while ($i + 1 -lt $len -and -not ($content[$i] -eq '*' -and $content[$i+1] -eq '/')) {
            if ($content[$i] -eq "`n") { $line++; $col = 1 }
            $i++
        }
        $i += 2
        continue
    }
    
    # Single quote string
    if ($ch -eq "'") {
        $i++
        while ($i -lt $len -and $content[$i] -ne "'") {
            if ($content[$i] -eq '\') { $i += 2; continue }
            if ($content[$i] -eq "`n") { $line++; $col = 1 }
            $i++
        }
        $i++
        continue
    }

    # Double quote string
    if ($ch -eq '"') {
        $i++
        while ($i -lt $len -and $content[$i] -ne '"') {
            if ($content[$i] -eq '\') { $i += 2; continue }
            if ($content[$i] -eq "`n") { $line++; $col = 1 }
            $i++
        }
        $i++
        continue
    }

    # Template literal string
    if ($ch -eq '`') {
        $i++
        while ($i -lt $len -and $content[$i] -ne '`') {
            if ($content[$i] -eq '\') { $i += 2; continue }
            if ($content[$i] -eq "`n") { $line++; $col = 1 }
            $i++
        }
        $i++
        continue
    }

    # Regex literal: simple heuristic after = ( , [ ! : ; return
    if ($ch -eq '/') {
        # Check previous non-whitespace char
        $prevIdx = $i - 1
        while ($prevIdx -ge 0 -and [char]::IsWhiteSpace($content[$prevIdx])) { $prevIdx-- }
        $prevCh = if ($prevIdx -ge 0) { $content[$prevIdx] } else { '' }
        if ($prevCh -match '[=(,\[!:;~?&|]|n|y') { # 'n' from return, 'y' from by
            $i++
            while ($i -lt $len -and $content[$i] -ne '/') {
                if ($content[$i] -eq '\') { $i += 2; continue }
                if ($content[$i] -eq '[') {
                    while ($i -lt $len -and $content[$i] -ne ']') {
                        if ($content[$i] -eq '\') { $i += 2; continue }
                        $i++
                    }
                }
                $i++
            }
            $i++ # skip closing /
            # skip regex flags
            while ($i -lt $len -and $content[$i] -match '[gimsuy]') { $i++ }
            continue
        }
    }

    # Count brackets in code
    if ($ch -eq '{') { $curly++ }
    elseif ($ch -eq '}') { $curly-- }
    elseif ($ch -eq '[') { $square++ }
    elseif ($ch -eq ']') { $square-- }
    elseif ($ch -eq '(') { $paren++ }
    elseif ($ch -eq ')') { $paren-- }

    if ($curly -lt 0) { Write-Output "Negative curly at ${line}:${col}"; break }
    if ($square -lt 0) { Write-Output "Negative square at ${line}:${col}"; break }
    if ($paren -lt 0) { Write-Output "Negative paren at ${line}:${col}"; break }

    $col++
    $i++
}

Write-Output "Code Balance: curly=$curly, square=$square, paren=$paren"
