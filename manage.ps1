<#
.SYNOPSIS
    内容编辑器运维脚本（地图 + 对话 + 精灵表 + 任务 + 数据表 + 成就 + 剧情演出 + 小游戏编辑器）。

.DESCRIPTION
    封装 scripts/docker-compose.yml 的常用操作：构建、启动、停止、重启、日志、状态、
    打开页面、进入容器、内容校验与内容备份。八个 Next.js 编辑器共用一个 Docker 镜像，
    并将宿主 rpg-monorepo/contents 挂载到容器内 /app/contents；
    通过 -Game 选择 contents/<game> 下的游戏项目（默认 SYLVIE_GAME / moonlit）。

.PARAMETER Action
    默认 status：
      up        构建并启动目标编辑器，等待健康检查
      down      停止并移除所有编辑器容器（不删除内容）
      restart   重启目标编辑器
      build     重新构建编辑器镜像（-Force 禁用缓存）
      logs      查看目标编辑器日志
      status    查看容器健康状态与访问地址
      dev       在本机启动目标 Next.js dev server（热更新，不经过 Docker）
      validate  执行 pnpm validate:content
      backup    打包当前游戏的内容 JSON、Tiled 地图与精灵图集到 backups/
      open      在浏览器打开目标编辑器
      shell     进入目标编辑器容器
      pull      拉取 Node 基础镜像

.PARAMETER Target
    map / dialogue / sprite / quest / data / achievement / cutscene / minigame / all，默认 all。

.PARAMETER Game
    要操作的游戏目录名（contents/<game>），例如 moonlit 或 my-rpg；缺省读取 SYLVIE_GAME 或 moonlit。

.PARAMETER Force
    build 时禁用 Docker 构建缓存。

.PARAMETER Follow
    logs 是否持续跟踪。

.PARAMETER Tail
    logs 显示末尾行数，默认 200。

.PARAMETER TimeoutSeconds
    up 等待健康检查的超时时间，默认 180 秒。

.PARAMETER NoWait
    up/restart 后不等待健康检查。

.EXAMPLE
    pwsh ./manage.ps1 up

.EXAMPLE
    pwsh ./manage.ps1 up -Target map

.EXAMPLE
    pwsh ./manage.ps1 logs -Target dialogue -Follow

.EXAMPLE
    pwsh ./manage.ps1 up -Target sprite

.EXAMPLE
    pwsh ./manage.ps1 up -Target quest

.EXAMPLE
    pwsh ./manage.ps1 up -Target data

.EXAMPLE
    pwsh ./manage.ps1 up -Target achievement

.EXAMPLE
    pwsh ./manage.ps1 up -Target cutscene

.EXAMPLE
    pwsh ./manage.ps1 up -Target minigame

.EXAMPLE
    pwsh ./manage.ps1 up -Game my-rpg

.EXAMPLE
    pwsh ./manage.ps1 status

.EXAMPLE
    pwsh ./manage.ps1 validate

.EXAMPLE
    pwsh ./manage.ps1 backup

.EXAMPLE
    pwsh ./manage.ps1 dev

.EXAMPLE
    pwsh ./manage.ps1 shell -Target map
#>
#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('up', 'down', 'restart', 'build', 'logs', 'status', 'dev', 'validate', 'backup', 'open', 'shell', 'pull')]
    [string]$Action = 'status',

    [ValidateSet('map', 'dialogue', 'sprite', 'quest', 'data', 'achievement', 'cutscene', 'minigame', 'all')]
    [string]$Target = 'all',

    [ValidatePattern('^[a-z][a-z0-9-]*$')]
    [string]$Game = '',

    [switch]$Force,
    [switch]$Follow,

    [ValidateRange(1, 10000)]
    [int]$Tail = 200,

    [ValidateRange(5, 600)]
    [int]$TimeoutSeconds = 180,

    [switch]$NoWait
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptRoot = $PSScriptRoot
$ComposeFile = Join-Path $ScriptRoot 'scripts/docker-compose.yml'
$EnvFile = Join-Path $ScriptRoot 'scripts/.env'
$MonorepoRoot = Join-Path $ScriptRoot 'rpg-monorepo'
$ContentRoot = Join-Path $MonorepoRoot 'contents'
$BackupRoot = Join-Path $ScriptRoot 'backups'

if ($Game) {
    $env:SYLVIE_GAME = $Game
}

$ContainerNames = @{
    'map-editor'      = 'sylvie-map-editor'
    'dialogue-editor' = 'sylvie-dialogue-editor'
    'sprite-editor'   = 'sylvie-sprite-editor'
    'quest-editor'    = 'sylvie-quest-editor'
    'data-editor'     = 'sylvie-data-editor'
    'achievement-editor' = 'sylvie-achievement-editor'
    'cutscene-editor' = 'sylvie-cutscene-editor'
    'minigame-editor' = 'sylvie-minigame-editor'
}

$ServiceLabels = @{
    'map-editor'      = '地图编辑器'
    'dialogue-editor' = '对话编辑器'
    'sprite-editor'   = '精灵表编辑器'
    'quest-editor'    = '任务编辑器'
    'data-editor'     = '数据表编辑器'
    'achievement-editor' = '图鉴/成就编辑器'
    'cutscene-editor' = '剧情演出编辑器'
    'minigame-editor' = '小游戏编辑器'
}

function Assert-Prerequisites {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw '未找到 docker 命令，请先安装并启动 Docker Desktop。'
    }
    if (-not (Test-Path -LiteralPath $ComposeFile)) {
        throw "未找到 compose 文件：$ComposeFile"
    }
    if (-not (Test-Path -LiteralPath $ContentRoot)) {
        throw "未找到内容目录：$ContentRoot"
    }
    & docker compose version *> $null
    if ($LASTEXITCODE -ne 0) {
        throw '当前 Docker 不支持 Compose v2，请升级 Docker Desktop。'
    }
}

function Assert-NodePrerequisites {
    if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
        throw '未找到 pnpm，请安装 Node.js 后执行 corepack enable。'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $MonorepoRoot 'package.json'))) {
        throw "未找到 monorepo 目录：$MonorepoRoot"
    }
}

function Invoke-Compose {
    param([Parameter(Mandatory)][string[]]$ComposeArgs)

    $dockerArgs = @('compose')
    if (Test-Path -LiteralPath $EnvFile) {
        $dockerArgs += @('--env-file', $EnvFile)
    }
    $dockerArgs += @('--file', $ComposeFile)
    $dockerArgs += $ComposeArgs

    & docker @dockerArgs
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose $($ComposeArgs -join ' ') 执行失败（退出码 $LASTEXITCODE）。"
    }
}

function Get-TargetServices {
    switch ($Target) {
        'map' { return @('map-editor') }
        'dialogue' { return @('dialogue-editor') }
        'sprite' { return @('sprite-editor') }
        'quest' { return @('quest-editor') }
        'data' { return @('data-editor') }
        'achievement' { return @('achievement-editor') }
        'cutscene' { return @('cutscene-editor') }
        'minigame' { return @('minigame-editor') }
        default { return @('map-editor', 'dialogue-editor', 'sprite-editor', 'quest-editor', 'data-editor', 'achievement-editor', 'cutscene-editor', 'minigame-editor') }
    }
}

function Get-EnvValue {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$Default
    )

    if (Test-Path -LiteralPath $EnvFile) {
        $line = Get-Content -LiteralPath $EnvFile |
            Where-Object { $_ -match "^\s*$([regex]::Escape($Name))\s*=" } |
            Select-Object -Last 1
        if ($line) {
            return ($line -split '=', 2)[1].Trim()
        }
    }
    return $Default
}

function Get-AccessUrls {
    $mapPort = Get-EnvValue -Name 'MAP_EDITOR_PORT' -Default '5175'
    $dialoguePort = Get-EnvValue -Name 'DIALOGUE_EDITOR_PORT' -Default '5176'
    $spritePort = Get-EnvValue -Name 'SPRITE_EDITOR_PORT' -Default '5177'
    $questPort = Get-EnvValue -Name 'QUEST_EDITOR_PORT' -Default '5178'
    $dataPort = Get-EnvValue -Name 'DATA_EDITOR_PORT' -Default '5179'
    $achievementPort = Get-EnvValue -Name 'ACHIEVEMENT_EDITOR_PORT' -Default '5180'
    $cutscenePort = Get-EnvValue -Name 'CUTSCENE_EDITOR_PORT' -Default '5181'
    $minigamePort = Get-EnvValue -Name 'MINIGAME_EDITOR_PORT' -Default '5182'
    return @{
        'map-editor'      = "http://localhost:$mapPort"
        'dialogue-editor' = "http://localhost:$dialoguePort"
        'sprite-editor'   = "http://localhost:$spritePort"
        'quest-editor'    = "http://localhost:$questPort"
        'data-editor'     = "http://localhost:$dataPort"
        'achievement-editor' = "http://localhost:$achievementPort"
        'cutscene-editor' = "http://localhost:$cutscenePort"
        'minigame-editor' = "http://localhost:$minigamePort"
    }
}

function Write-AccessUrls {
    $urls = Get-AccessUrls
    Write-Host ''
    Write-Host '访问地址（以 scripts/.env 为准）：' -ForegroundColor Cyan
    if ($Target -in @('map', 'all')) {
        Write-Host "  地图编辑器   $($urls['map-editor'])"
    }
    if ($Target -in @('dialogue', 'all')) {
        Write-Host "  对话编辑器   $($urls['dialogue-editor'])"
    }
    if ($Target -in @('sprite', 'all')) {
        Write-Host "  精灵表编辑器 $($urls['sprite-editor'])"
    }
    if ($Target -in @('quest', 'all')) {
        Write-Host "  任务编辑器   $($urls['quest-editor'])"
    }
    if ($Target -in @('data', 'all')) {
        Write-Host "  数据表编辑器 $($urls['data-editor'])"
    }
    if ($Target -in @('achievement', 'all')) {
        Write-Host "  图鉴/成就编辑器 $($urls['achievement-editor'])"
    }
    if ($Target -in @('cutscene', 'all')) {
        Write-Host "  剧情演出编辑器 $($urls['cutscene-editor'])"
    }
    if ($Target -in @('minigame', 'all')) {
        Write-Host "  小游戏编辑器 $($urls['minigame-editor'])"
    }
    Write-Host "  内容目录     $ContentRoot"
}

function Get-ContainerHealth {
    param([Parameter(Mandatory)][string]$ContainerName)

    $result = & docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $ContainerName 2>$null
    if ($LASTEXITCODE -ne 0) {
        return $null
    }
    return ($result | Select-Object -First 1)
}

function Wait-TargetHealthy {
    if ($NoWait) {
        Write-Host '已跳过健康检查等待。' -ForegroundColor DarkGray
        return
    }

    $services = Get-TargetServices
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    foreach ($service in $services) {
        $container = $ContainerNames[$service]
        $label = $ServiceLabels[$service]
        Write-Host "等待 $label 就绪（最长 ${TimeoutSeconds}s）..." -ForegroundColor Cyan

        $ready = $false
        while ((Get-Date) -lt $deadline) {
            $health = Get-ContainerHealth -ContainerName $container
            if ($health -in @('healthy', 'running')) {
                Write-Host "$label 已就绪。" -ForegroundColor Green
                $ready = $true
                break
            }
            if ($health -eq 'unhealthy') {
                throw "$label 健康检查失败，请执行：pwsh ./manage.ps1 logs -Target $Target -Follow"
            }
            Start-Sleep -Seconds 2
        }

        if (-not $ready) {
            throw "等待 $label 就绪超时，请执行：pwsh ./manage.ps1 logs -Target $Target -Follow"
        }
    }
}

function Write-Status {
    Invoke-Compose -ComposeArgs @('ps')

    Write-Host ''
    Write-Host '容器健康状态：' -ForegroundColor Cyan
    foreach ($service in @('map-editor', 'dialogue-editor', 'sprite-editor', 'quest-editor', 'data-editor', 'achievement-editor', 'cutscene-editor', 'minigame-editor')) {
        $container = $ContainerNames[$service]
        $health = Get-ContainerHealth -ContainerName $container
        $label = $ServiceLabels[$service]
        if ($null -eq $health) {
            Write-Host "  $label 未启动" -ForegroundColor DarkGray
            continue
        }
        $color = if ($health -in @('healthy', 'running')) { 'Green' }
                 elseif ($health -eq 'unhealthy') { 'Red' }
                 else { 'Yellow' }
        Write-Host "  $label  $health" -ForegroundColor $color
    }
    Write-AccessUrls
}

function Invoke-DevMode {
    Assert-NodePrerequisites
    $urls = Get-AccessUrls
    $services = Get-TargetServices

    if (-not (Test-Path -LiteralPath (Join-Path $MonorepoRoot 'node_modules'))) {
        Write-Host '未检测到 node_modules，先执行 pnpm install ...' -ForegroundColor Yellow
        Push-Location $MonorepoRoot
        try {
            & pnpm install
            if ($LASTEXITCODE -ne 0) {
                throw "pnpm install 失败（退出码 $LASTEXITCODE）。"
            }
        }
        finally {
            Pop-Location
        }
    }

    $packageNames = @{
        'map-editor'      = '@sylvie/map-editor'
        'dialogue-editor' = '@sylvie/dialogue-editor'
        'sprite-editor'   = '@sylvie/sprite-editor'
        'quest-editor'    = '@sylvie/quest-editor'
        'data-editor'     = '@sylvie/data-editor'
        'achievement-editor' = '@sylvie/achievement-editor'
        'cutscene-editor' = '@sylvie/cutscene-editor'
        'minigame-editor' = '@sylvie/minigame-editor'
    }
    foreach ($service in $services) {
        $package = $packageNames[$service]
        $url = $urls[$service]
        $label = $ServiceLabels[$service]
        Write-Host "启动 $label：$url" -ForegroundColor Cyan
        $gamePrefix = if ($env:SYLVIE_GAME) { "$env:SYLVIE_GAME='$($env:SYLVIE_GAME)'; " } else { '' }
        $command = "Set-Location -LiteralPath '$MonorepoRoot'; ${gamePrefix}pnpm --filter $package dev"
        Start-Process -FilePath 'pwsh' -ArgumentList @('-NoExit', '-Command', $command) | Out-Null
    }

    Write-Host '已在新 PowerShell 窗口启动开发服务器；Ctrl+C 结束对应窗口即可。' -ForegroundColor Green
}

function Resolve-ActiveGame {
    if ($env:SYLVIE_GAME) {
        return $env:SYLVIE_GAME.Trim()
    }
    return (Get-EnvValue -Name 'SYLVIE_GAME' -Default 'moonlit')
}

function Invoke-Backup {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $activeGame = Resolve-ActiveGame
    $gameContentRoot = Join-Path $ContentRoot $activeGame
    if (-not (Test-Path -LiteralPath (Join-Path $gameContentRoot 'content'))) {
        throw "找不到游戏内容目录：contents/$activeGame/content"
    }

    $temp = Join-Path ([System.IO.Path]::GetTempPath()) "sylvie-editors-backup-$stamp"
    $staging = Join-Path $temp "contents/$activeGame"
    $dataDir = Join-Path $staging 'content/src/data'
    $mapsDir = Join-Path $staging 'game/assets/maps'
    $atlasesDir = Join-Path $staging 'game/assets/atlases'
    New-Item -ItemType Directory -Force -Path $dataDir, $mapsDir, $atlasesDir | Out-Null

    $sourceData = Join-Path $gameContentRoot 'content/src/data'
    if (Test-Path -LiteralPath $sourceData) {
        Copy-Item -Path (Join-Path $sourceData '*.json') -Destination $dataDir -Force
    }
    $sourceMaps = Join-Path $gameContentRoot 'game/assets/maps'
    if (Test-Path -LiteralPath $sourceMaps) {
        Copy-Item -Path (Join-Path $sourceMaps '*.json') -Destination $mapsDir -Force
    }
    $sourceAtlases = Join-Path $gameContentRoot 'game/assets/atlases'
    if (Test-Path -LiteralPath $sourceAtlases) {
        Copy-Item -Path (Join-Path $sourceAtlases '*') -Destination $atlasesDir -Force
    }
    $gameConfig = Join-Path $gameContentRoot 'game.config.json'
    if (Test-Path -LiteralPath $gameConfig) {
        Copy-Item -LiteralPath $gameConfig -Destination $staging -Force
    }

    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
    $zip = Join-Path $BackupRoot "sylvie-editors-$activeGame-$stamp.zip"
    Compress-Archive -Path (Join-Path $temp '*') -DestinationPath $zip -Force
    Remove-Item -LiteralPath $temp -Recurse -Force

    Write-Host "内容备份完成（$activeGame）：$zip" -ForegroundColor Green
}

if ($Action -in @('up', 'down', 'restart', 'build', 'logs', 'status', 'shell', 'pull')) {
    Assert-Prerequisites
}

switch ($Action) {
    'up' {
        $services = Get-TargetServices
        Invoke-Compose -ComposeArgs (@('up', '-d', '--build') + $services)
        Wait-TargetHealthy
        Write-AccessUrls
    }

    'down' {
        Invoke-Compose -ComposeArgs @('down')
        Write-Host '所有编辑器容器已停止并移除（内容目录未受影响）。' -ForegroundColor Green
    }

    'restart' {
        Invoke-Compose -ComposeArgs (@('restart') + (Get-TargetServices))
        Wait-TargetHealthy
        Write-AccessUrls
    }

    'build' {
        $buildArgs = @('build')
        if ($Force) {
            $buildArgs += '--no-cache'
        }
        $buildArgs += Get-TargetServices
        Invoke-Compose -ComposeArgs $buildArgs
        Write-Host '镜像构建完成。' -ForegroundColor Green
    }

    'logs' {
        $logArgs = @('logs', '--tail', "$Tail")
        if ($Follow) {
            $logArgs += '-f'
        }
        $logArgs += Get-TargetServices
        Invoke-Compose -ComposeArgs $logArgs
    }

    'status' {
        Write-Status
    }

    'dev' {
        Invoke-DevMode
    }

    'validate' {
        Assert-NodePrerequisites
        Push-Location $MonorepoRoot
        try {
            $activeGame = Resolve-ActiveGame
            if ($activeGame -eq 'moonlit' -and -not $Game) {
                & pnpm validate:content
            } else {
                & node ../scripts/game.mjs validate $activeGame
            }
            if ($LASTEXITCODE -ne 0) {
                throw "内容校验失败（退出码 $LASTEXITCODE）。"
            }
        }
        finally {
            Pop-Location
        }
    }

    'backup' {
        Invoke-Backup
    }

    'open' {
        $urls = Get-AccessUrls
        foreach ($service in Get-TargetServices) {
            Start-Process $urls[$service] | Out-Null
        }
        Write-AccessUrls
    }

    'shell' {
        if ($Target -eq 'all') {
            throw 'shell 需要 -Target map、dialogue、sprite、quest、data、achievement、cutscene 或 minigame。'
        }
        $service = (Get-TargetServices)[0]
        Invoke-Compose -ComposeArgs @('exec', $service, 'sh')
    }

    'pull' {
        & docker pull node:22-alpine
        if ($LASTEXITCODE -ne 0) {
            throw '拉取 node:22-alpine 失败。'
        }
        Write-Host '基础镜像已更新；可执行 pwsh ./manage.ps1 build -Force 重建。' -ForegroundColor Green
    }
}
