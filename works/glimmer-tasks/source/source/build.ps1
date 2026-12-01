$ErrorActionPreference = 'Stop'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
$references = @('System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Runtime.Serialization.dll','System.Xaml.dll','WPF\WindowsBase.dll','WPF\PresentationCore.dll','WPF\PresentationFramework.dll')
$arguments = @('/nologo','/target:winexe','/optimize+','/platform:anycpu',('/out:' + (Join-Path $PSScriptRoot '..\微光任务.exe')),('/win32manifest:' + (Join-Path $PSScriptRoot 'app.manifest')),('/resource:' + (Join-Path $PSScriptRoot 'Window.xaml') + ',Glimmer.Window.xaml'))
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'app.ico')) { $arguments += '/win32icon:' + (Join-Path $PSScriptRoot 'app.ico') }
foreach ($reference in $references) { $arguments += '/reference:' + (Join-Path $framework $reference) }
$arguments += Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.cs' | ForEach-Object { $_.FullName }
& $compiler $arguments
if ($LASTEXITCODE -ne 0) { throw '编译失败' }
Write-Output '已生成：微光任务.exe'
