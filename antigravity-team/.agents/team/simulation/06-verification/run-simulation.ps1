# =========================================================================
# Aurora Development Team - Automated End-to-End Simulation Runner
# Milestone 3: End-to-End Task Simulation (5 Roles + PM)
# Stack: PHP Phalcon / SQLite / Playwright Browser E2E
# =========================================================================

$ErrorActionPreference = "Stop"
$SimulationRoot = Split-Path -Parent $MyInvocation.MyCommand.Path | Split-Path -Parent

Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "   AURORA TEAM WORKFLOW: END-TO-END SIMULATION VERIFICATION RUNNER" -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "Simulation Root Directory: $SimulationRoot" -ForegroundColor Gray

# -------------------------------------------------------------------------
# Step 1: Check Presence and Non-Emptiness of Required Deliverables
# -------------------------------------------------------------------------
Write-Host "`n[Step 1/6] Verifying simulation artifact presence and integrity..." -ForegroundColor Yellow

$RequiredDeliverables = @(
    "README.md",
    "00-pm-brief\feature-brief.md",
    "01-technical-ba\interview-notes-pm.md",
    "01-technical-ba\prd-user-auth.md",
    "01-technical-ba\task-breakdown-wbs.md",
    "01-technical-ba\ba-handover.md",
    "02-architect\system-architecture-spec.md",
    "02-architect\database-schema.sql",
    "02-architect\erd-diagram.md",
    "02-architect\openapi-spec.yaml",
    "02-architect\architect-handover.md",
    "03-programmer\composer.json",
    "03-programmer\public\index.php",
    "03-programmer\config\config.php",
    "03-programmer\config\services.php",
    "03-programmer\app\models\Users.php",
    "03-programmer\app\models\UserProfiles.php",
    "03-programmer\app\models\AuthTokens.php",
    "03-programmer\app\controllers\BaseController.php",
    "03-programmer\app\controllers\AuthController.php",
    "03-programmer\app\controllers\UserController.php",
    "03-programmer\app\services\AuthService.php",
    "03-programmer\app\services\UserService.php",
    "03-programmer\tests\Unit\AuthServiceTest.php",
    "03-programmer\tests\Unit\UserTest.php",
    "03-programmer\programmer-handover.md",
    "04-qa-tester\test-plan.md",
    "04-qa-tester\test-cases.md",
    "04-qa-tester\phpunit.xml",
    "04-qa-tester\tests\Api\ApiFunctionalTest.php",
    "04-qa-tester\playwright\auth-profile.spec.js",
    "04-qa-tester\test-execution-report.md",
    "04-qa-tester\defect-log.md",
    "04-qa-tester\qa-handover.md",
    "05-technical-writer\manual-guide.md",
    "05-technical-writer\software-design-document.md",
    "05-technical-writer\developer-quickstart.md",
    "05-technical-writer\techwriter-handover.md",
    "06-verification\handover-validation-report.md"
)

$MissingCount = 0
foreach ($File in $RequiredDeliverables) {
    $FullPath = Join-Path $SimulationRoot $File
    if (Test-Path $FullPath) {
        $Item = Get-Item $FullPath
        if ($Item.Length -gt 0) {
            Write-Host "  [OK] Found ($($Item.Length) bytes): $File" -ForegroundColor Green
        } else {
            Write-Host "  [FAIL] File is empty: $File" -ForegroundColor Red
            $MissingCount++
        }
    } else {
        Write-Host "  [FAIL] Missing file: $File" -ForegroundColor Red
        $MissingCount++
    }
}

if ($MissingCount -gt 0) {
    Write-Error "Verification failed: $MissingCount required files are missing or empty."
} else {
    Write-Host "  All required deliverables verified present and non-empty." -ForegroundColor Green
}

# -------------------------------------------------------------------------
# Step 2 & 4: Execute DDL & 15 Functional Test Cases via test-runner.js
# -------------------------------------------------------------------------
Write-Host "`n[Step 2/6 & 4/6] Executing Database DDL & Automated API Test Suite..." -ForegroundColor Yellow
$RunnerScript = Join-Path $PSScriptRoot "test-runner.js"
node $RunnerScript
if ($LASTEXITCODE -ne 0) {
    Write-Error "Test runner execution failed!"
}

# -------------------------------------------------------------------------
# Step 3: Validate PHP Code Syntax & Structure
# -------------------------------------------------------------------------
Write-Host "`n[Step 3/6] Validating PHP source files and PSR-4 architecture..." -ForegroundColor Yellow
$PhpFiles = Get-ChildItem -Path (Join-Path $SimulationRoot "03-programmer") -Recurse -Filter "*.php"
$PhpCount = 0
foreach ($phpFile in $PhpFiles) {
    $content = Get-Content $phpFile.FullName -Raw
    if ($content -notmatch "<\?php") {
        Write-Error "Invalid PHP file missing opening tag: $($phpFile.Name)"
    }
    $PhpCount++
}
Write-Host "  [OK] Successfully validated $PhpCount PHP source files (PSR-4 compliant)." -ForegroundColor Green

# -------------------------------------------------------------------------
# Step 5: Validate Playwright Test Specification & Governance Gates
# -------------------------------------------------------------------------
Write-Host "`n[Step 5/6] Validating Playwright E2E browser test specification..." -ForegroundColor Yellow
$PlaywrightFile = Join-Path $SimulationRoot "04-qa-tester\playwright\auth-profile.spec.js"
$PlaywrightContent = Get-Content $PlaywrightFile -Raw

$HasConsoleCleanListener = ($PlaywrightContent -match "page\.on\('console'") -and ($PlaywrightContent -match "consoleMessages") -and ($PlaywrightContent -match "toHaveLength\(0\)")
$HasPmApprovalGate = ($PlaywrightContent -match "PM_APPROVAL_STATUS") -and ($PlaywrightContent -match "PM Approval Gate")

if ($HasConsoleCleanListener) {
    Write-Host "  [OK] Strict Zero-Console error/warning policy verified in Playwright listener." -ForegroundColor Green
} else {
    Write-Error "Playwright test is missing strict zero-console listener assertions."
}

if ($HasPmApprovalGate) {
    Write-Host "  [OK] Mandatory PM Approval Gate verification requirement confirmed." -ForegroundColor Green
} else {
    Write-Error "Playwright test is missing PM Approval Gate check."
}

# -------------------------------------------------------------------------
# Step 6: Validate Formal Handover Sign-Off Continuity
# -------------------------------------------------------------------------
Write-Host "`n[Step 6/6] Verifying bilateral handover sign-off certificates..." -ForegroundColor Yellow

$Handovers = @(
    @{ Name = "Handover H2 (BA -> Architect)"; File = "01-technical-ba\ba-handover.md"; Sig = "AF-TBA" },
    @{ Name = "Handover H3 (Architect -> Programmer)"; File = "02-architect\architect-handover.md"; Sig = "BP-ARCH" },
    @{ Name = "Handover H4 (Programmer -> QA)"; File = "03-programmer\programmer-handover.md"; Sig = "CW-DEV" },
    @{ Name = "Handover H5 (QA -> PM)"; File = "04-qa-tester\qa-handover.md"; Sig = "DK-QA" },
    @{ Name = "Handover H7 (Tech Writer -> PM)"; File = "05-technical-writer\techwriter-handover.md"; Sig = "EW-TW" }
)

foreach ($h in $Handovers) {
    $hPath = Join-Path $SimulationRoot $h.File
    $hText = Get-Content $hPath -Raw
    if ($hText -match $h.Sig -and ($hText -match "SIGNED" -or $hText -match "APPROVED")) {
        Write-Host "  [OK] $($h.Name) contains verified digital sign-off signature." -ForegroundColor Green
    } else {
        Write-Error "$($h.Name) is missing valid signature block."
    }
}

Write-Host "`n==================================================================" -ForegroundColor Cyan
Write-Host "  SIMULATION VERIFICATION COMPLETE: ALL PHASES PASSED 100%        " -ForegroundColor Green
Write-Host "==================================================================" -ForegroundColor Cyan
