# Draws the pages of a PDF with the PDF reader built into Windows
# (Windows.Data.Pdf) into PNG files 1.png, 2.png... in the folder -Out (for
# tests/support/windows-reader.ts). Fails when Windows can't open the file.
param(
	[Parameter(Mandatory = $true)][string]$Pdf,
	[Parameter(Mandatory = $true)][string]$Out
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]

# PowerShell can't wait for Windows Runtime operations by itself.
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
	Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$forResult = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$forAction = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1

function Wait-Result($operation, [type]$type) {
	$task = $forResult.MakeGenericMethod($type).Invoke($null, @($operation))
	$task.Wait()
	return $task.Result
}

$file = Wait-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Pdf)) ([Windows.Storage.StorageFile])
$document = Wait-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])

for ($i = 0; $i -lt $document.PageCount; $i++) {
	$page = $document.GetPage($i)
	$stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
	$forAction.Invoke($null, @($page.RenderToStreamAsync($stream))).Wait()
	$reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
	$target = [System.IO.File]::Create((Join-Path $Out "$($i + 1).png"))
	$reader.CopyTo($target)
	$target.Close()
	$page.Dispose()
}
Write-Output $document.PageCount
