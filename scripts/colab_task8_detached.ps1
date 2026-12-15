# Starts scripts/colab_task8_detached.sh in the Linux shell (default distro) as a process of its own, outside
# the process tree of the terminal or session that runs this file, so the Task 8 job keeps running when they
# end. Its wsl.exe lives as long as the job, which keeps the distro running. Log: data/task8/detached.log.
#   powershell -NoProfile -File scripts\colab_task8_detached.ps1 qwen3-8b sarvam-m
#   powershell -NoProfile -File scripts\colab_task8_detached.ps1 -DryRun qwen3-8b   (DRY_RUN=1: no machine)
# Stop the job from the Linux shell: pkill -TERM -f scripts/colab_task8.sh
param([switch]$DryRun, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Models)
if (-not $Models) { Write-Error 'name at least one model key'; exit 2 }
foreach ($m in $Models) {
    if ($m -notmatch '^[A-Za-z0-9.\-]+$') { Write-Error "not a model key: $m"; exit 2 }
}
$dir = (& wsl.exe -e wslpath -u ($PSScriptRoot -replace '\\', '/'))
if ($LASTEXITCODE -ne 0 -or -not $dir) { Write-Error 'wslpath failed'; exit 1 }
$dry = if ($DryRun) { 'env DRY_RUN=1 ' } else { '' }
$cmd = 'wsl.exe -e ' + $dry + 'bash -l "' + $dir.Trim() + '/colab_task8_detached.sh" ' + ($Models -join ' ')
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
if ($r.ReturnValue -ne 0) { Write-Error "Win32_Process.Create returned $($r.ReturnValue)"; exit 1 }
"started: wsl.exe process $($r.ProcessId); log: data/task8/detached.log"
