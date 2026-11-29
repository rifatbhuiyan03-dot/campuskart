$ids = @(
  'authModal',
  'closeAuthModalBtn',
  'tabLoginBtn',
  'tabRegisterBtn',
  'loginForm',
  'registerForm',
  'idCardFrontDropzone',
  'idCardFrontInput',
  'regName',
  'regStudentId',
  'regDepartment',
  'regBloodGroup',
  'regSemesterEnrolled',
  'regValidUntil',
  'regEmail',
  'sendOtpBtn',
  'otpInputSection',
  'regOtpInput',
  'verifyOtpBtn',
  'regPassword',
  'regConfirmPassword',
  'submitRegBtn',
  'postItemModal',
  'postTitle',
  'postCategory',
  'postCourse',
  'dropzoneArea',
  'postImageFileInput',
  'postDescription'
)

$content = Get-Content 'index.html' -Raw
foreach ($id in $ids) {
  $regex = [regex]::Escape("id=`"$id`"")
  $matches = [regex]::Matches($content, $regex)
  Write-Output "$id : $($matches.Count)"
}
