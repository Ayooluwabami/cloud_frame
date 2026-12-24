# Cloud Frame M0-A inventory. Windows PowerShell 5.1 or later.
# Reads local inventory and writes a new JSON file beside this script.
# Does not install software, change settings, enumerate user files or run benchmarks.
[CmdletBinding()]
param(
    [ValidateSet('A', 'B')]
    [string]$LaptopLabel = 'A'
)

$ErrorActionPreference = 'Stop'
$collectionIssues = New-Object 'System.Collections.Generic.List[string]'

function Read-InventorySection {
    param([string]$Section, [scriptblock]$Query)
    try {
        & $Query
    }
    catch {
        # Exclude raw provider errors, which can include host/user identifiers.
        $collectionIssues.Add("${Section}: unavailable; not evidence of absence or failure.")
        return $null
    }
}

$system = Read-InventorySection 'System' {
    Get-CimInstance -ClassName Win32_ComputerSystem |
        Select-Object Manufacturer, Model, SystemType, TotalPhysicalMemory, HypervisorPresent
}
$os = Read-InventorySection 'Operating system' {
    Get-CimInstance -ClassName Win32_OperatingSystem |
        Select-Object Caption, Version, BuildNumber, OSArchitecture,
            TotalVisibleMemorySize, FreePhysicalMemory
}
$cpus = @(Read-InventorySection 'Processor' {
    Get-CimInstance -ClassName Win32_Processor |
        Select-Object Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors,
            MaxClockSpeed, AddressWidth, VirtualizationFirmwareEnabled,
            VMMonitorModeExtensions, SecondLevelAddressTranslationExtensions
})
$memory = @(Read-InventorySection 'Memory modules' {
    Get-CimInstance -ClassName Win32_PhysicalMemory |
        Select-Object Capacity, Speed, ConfiguredClockSpeed, FormFactor,
            SMBIOSMemoryType
})
$disks = @(Read-InventorySection 'Disk devices' {
    Get-CimInstance -ClassName Win32_DiskDrive |
        Select-Object Index, Model, Size, InterfaceType, MediaType, Status
})
$volumes = @(Read-InventorySection 'Local fixed volumes' {
    Get-CimInstance -ClassName Win32_LogicalDisk -Filter 'DriveType = 3' |
        Select-Object DeviceID, FileSystem, Size, FreeSpace
})
$network = @(Read-InventorySection 'Physical network adapters' {
    Get-CimInstance -ClassName Win32_NetworkAdapter -Filter 'PhysicalAdapter = True' |
        Select-Object Name, AdapterType, Speed, NetEnabled, NetConnectionStatus
})
$batteries = @(Read-InventorySection 'Battery' {
    Get-CimInstance -ClassName Win32_Battery |
        Select-Object BatteryStatus, EstimatedChargeRemaining, DesignVoltage
})

$report = [ordered]@{
    schemaVersion = '1.0'
    project = 'Cloud Frame'
    milestone = 'M0-A'
    laptopLabel = $LaptopLabel
    collectedAtUtc = [DateTime]::UtcNow.ToString('o')
    collectionMode = 'Local read-only inventory; output file creation only'
    units = [ordered]@{
        TotalPhysicalMemory = 'bytes'
        TotalVisibleMemorySize = 'KiB'
        FreePhysicalMemory = 'KiB; instantaneous reading, not workload capacity'
        Capacity = 'bytes'
        Size = 'bytes'
        FreeSpace = 'bytes'
        MaxClockSpeed = 'MHz'
        memorySpeed = 'Reported SMBIOS speed; provider/platform dependent'
        networkSpeed = 'bits per second; reported value, not measured throughput'
        EstimatedChargeRemaining = 'percent; not battery health'
        DesignVoltage = 'millivolts'
    }
    system = $system
    operatingSystem = $os
    processors = $cpus
    memoryModules = $memory
    diskDevices = $disks
    fixedVolumes = $volumes
    physicalNetworkAdapters = $network
    batteries = $batteries
    collectionIssues = @($collectionIssues.ToArray())
    interpretationLimits = @(
        'Null or missing values are unknown, not false or zero.',
        'Windows-reported virtualization features are preliminary; actual guest validation remains M0-B.',
        'An active Windows hypervisor may affect the reported virtualization fields.',
        'Disk Status is a coarse provider status, not a SMART or durability certification.',
        'Disk device MediaType may not distinguish SSD from HDD.',
        'Memory module data does not prove that RAM can be upgraded.',
        'No temperatures, stress, disk IO, network isolation, backup restore or guest boot were tested.',
        'USB capabilities, external backup capacity and household-network isolation require separate review.',
        'Connected external fixed disks may appear; identify the internal disk manually.'
    )
}

if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    throw 'Save this script to a local writable folder and run that saved file.'
}
$fileName = 'CloudFrame-Laptop-{0}-{1}-{2}.json' -f $LaptopLabel,
    [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'),
    [Guid]::NewGuid().ToString('N').Substring(0, 8)
$outputPath = Join-Path -Path $PSScriptRoot -ChildPath $fileName
$json = $report | ConvertTo-Json -Depth 8
$encoding = New-Object System.Text.UTF8Encoding($false)
$bytes = $encoding.GetBytes($json)
# CreateNew refuses to overwrite an existing report.
$stream = [System.IO.File]::Open($outputPath, [System.IO.FileMode]::CreateNew,
    [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
try {
    $stream.Write($bytes, 0, $bytes.Length)
}
finally {
    $stream.Dispose()
}
Write-Host "Inventory saved: $outputPath"
Write-Host 'Review the JSON before sharing. No benchmarks or configuration changes were performed.'
Write-Host ("Unavailable sections: {0}" -f $collectionIssues.Count)
