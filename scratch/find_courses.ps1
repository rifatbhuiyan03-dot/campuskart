$content = Get-Content 'js/data.js' -Raw
$matches = [regex]::Matches($content, "courseCode:\s*'([^']+)'")
$courses = @()
foreach ($m in $matches) {
    $courses += $m.Groups[1].Value
}
$courses | Select-Object -Unique
