# Installs or upgrades Phrenum for use on this computer, on Windows 11. In PowerShell run as administrator:
#
#   irm https://raw.githubusercontent.com/gaspware/phrenum/main/install.ps1 | iex
#
# Phrenum runs in a WSL distribution of its own, named Phrenum, with Docker Engine inside it.
# Keep this file ASCII. It is run with iex, so it must not call exit.

function Install-Phrenum {
    $distro = 'Phrenum'
    $url = 'http://app.phrenum.localhost:3000'
    # The branch or tag install.sh is taken from, for testing.
    $ref = if ($env:PLENUM_REF) { $env:PLENUM_REF } else { 'main' }
    if ($ref -notmatch '^[A-Za-z0-9._/-]+$') { throw "Not a branch or tag: $ref" }
    $env:WSL_UTF8 = '1'

    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $admin = [Security.Principal.WindowsBuiltInRole]::Administrator
    if (-not ([Security.Principal.WindowsPrincipal]$identity).IsInRole($admin)) {
        throw 'Open PowerShell with "Run as administrator" and run the line again.'
    }
    if ([Environment]::OSVersion.Version.Build -lt 22000) { throw 'Windows 11 is needed.' }

    wsl.exe --version | Out-Null
    if ($LASTEXITCODE -ne 0) {
        wsl.exe --install --no-distribution
        if ($LASTEXITCODE -ne 0) { throw 'WSL could not be installed.' }
        Write-Host '==> Restart the computer, then run the same line again.'
        return
    }

    if (@(wsl.exe --list --quiet) -notcontains $distro) {
        Write-Host '==> Installing Ubuntu for Phrenum'
        wsl.exe --install -d Ubuntu-24.04 --name $distro --no-launch
        if ($LASTEXITCODE -ne 0) {
            throw 'Ubuntu could not be installed. Run "wsl --update", check that virtualization is on, and try again.'
        }
    }

    # Every run, so that a first run that stopped halfway is repaired.
    wsl.exe -d $distro -u root --exec sh -c "grep -qs '^systemd=true' /etc/wsl.conf || { printf '\n[boot]\nsystemd=true\n' >> /etc/wsl.conf; exit 3; }"
    if ($LASTEXITCODE -eq 3) { wsl.exe --terminate $distro | Out-Null }
    elseif ($LASTEXITCODE -ne 0) { throw 'Ubuntu did not start. Restart the computer and run the line again.' }

    # WSL stops a distribution nobody uses, services and all. This task keeps it running from sign-in.
    $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless wsl.exe -d $distro --exec sleep infinity"
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity.Name
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask -TaskName $distro -Action $action -Trigger $trigger -Settings $settings -Force -ErrorAction Stop | Out-Null
    Start-ScheduledTask -TaskName $distro -ErrorAction Stop

    # Fails when some unit failed, which does not matter here.
    wsl.exe -d $distro -u root --exec systemctl is-system-running --wait | Out-Null

    $script = "https://raw.githubusercontent.com/gaspware/phrenum/$ref/install.sh"
    wsl.exe -d $distro -u root --exec sh -c "set -e; command -v curl >/dev/null || { apt-get update -q; apt-get install -y -q curl ca-certificates; }; curl -fsSL $script -o /root/install.sh; PLENUM_LOCAL=1 sh /root/install.sh"
    if ($LASTEXITCODE -ne 0) { throw 'Phrenum was not installed. See the messages above.' }

    Write-Host "==> Open $url (the setup code, if you need one, is above)"
    Start-Process $url
}

Install-Phrenum
