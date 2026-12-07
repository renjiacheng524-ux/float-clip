param(
  [Parameter(Mandatory = $true)]
  [string]$ImagePath
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Emit-Result {
  param(
    [bool]$Ok,
    [string]$Text = '',
    [string]$ErrorMessage = ''
  )
  $payload = if ($Ok) {
    @{ ok = $true; text = $Text }
  } else {
    @{ ok = $false; error = $ErrorMessage }
  }
  $payload | ConvertTo-Json -Compress -Depth 4
}

try {
  if (-not (Test-Path -LiteralPath $ImagePath)) {
    Emit-Result -Ok $false -ErrorMessage "Image file not found: $ImagePath"
    exit 0
  }

  Add-Type -AssemblyName System.Runtime.WindowsRuntime

  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType=WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]

  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.IsGenericMethod -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
  })[0]

  function Await-WinRT {
    param(
      [Parameter(Mandatory = $true)]
      $AsyncOp,
      [Parameter(Mandatory = $true)]
      [Type]$ResultType
    )
    $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($AsyncOp))
    $netTask.Wait() | Out-Null
    return $netTask.Result
  }

  $fullPath = (Resolve-Path -LiteralPath $ImagePath).Path
  $storageFile = Await-WinRT -AsyncOp ([Windows.Storage.StorageFile]::GetFileFromPathAsync($fullPath)) -ResultType ([Windows.Storage.StorageFile])
  $stream = Await-WinRT -AsyncOp ($storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) -ResultType ([Windows.Storage.Streams.IRandomAccessStream])

  $softwareBitmap = $null
  try {
    $decoder = Await-WinRT -AsyncOp ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) -ResultType ([Windows.Graphics.Imaging.BitmapDecoder])
    $softwareBitmap = Await-WinRT -AsyncOp ($decoder.GetSoftwareBitmapAsync()) -ResultType ([Windows.Graphics.Imaging.SoftwareBitmap])
  } finally {
    if ($stream) { $stream.Dispose() }
  }

  try {
    $engine = $null
    try {
      $zhLang = [Windows.Globalization.Language]::new('zh-Hans-CN')
      $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($zhLang)
    } catch {
      $engine = $null
    }

    if (-not $engine) {
      $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    }

    if (-not $engine) {
      Emit-Result -Ok $false -ErrorMessage 'Windows OCR engine is unavailable for installed languages.'
      exit 0
    }

    $ocrResult = Await-WinRT -AsyncOp ($engine.RecognizeAsync($softwareBitmap)) -ResultType ([Windows.Media.Ocr.OcrResult])

    $lines = @()
    if ($ocrResult -and $ocrResult.Lines) {
      foreach ($line in $ocrResult.Lines) {
        if ($line.Text) {
          $lines += $line.Text.Trim()
        }
      }
    }

    $joined = ($lines -join "`n").Trim()
    Emit-Result -Ok $true -Text $joined
  } finally {
    if ($softwareBitmap) { $softwareBitmap.Dispose() }
  }
} catch {
  Emit-Result -Ok $false -ErrorMessage $_.Exception.Message
}
