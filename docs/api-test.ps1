# 代码片段智能管理平台 —— 接口冒烟测试（PowerShell + curl）
# 用法：先 docker compose up -d（或 IDEA 里跑后端），再执行：
#   powershell -ExecutionPolicy Bypass -File docs\api-test.ps1
# 默认走 http://127.0.0.1（nginx 80 端口，/api 反代到后端）；直接测后端可改 -Base http://127.0.0.1:8080

param([string]$Base = 'http://127.0.0.1')

$ErrorActionPreference = 'Stop'
$curl = 'C:\Windows\System32\curl.exe'
$script:pass = 0
$script:fail = 0
$script:lines = @()

function Call {
    param([string]$Method, [string]$Path, [string]$Token, $Body)
    $a = @('-s', '-X', $Method, "$Base$Path", '-H', 'Content-Type: application/json', '--max-time', '20', '-w', "`n%{http_code}")
    if ($Token) { $a += @('-H', "Authorization: Bearer $Token") }
    if ($null -ne $Body) {
        $f = [IO.Path]::GetTempFileName()
        [IO.File]::WriteAllText($f, ($Body | ConvertTo-Json -Compress -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
        $a += @('--data-binary', "@$f")
    }
    $raw = & $curl @a
    $raw = ($raw -join "`n")
    $idx = $raw.LastIndexOf("`n")
    $code = [int]$raw.Substring($idx + 1).Trim()
    $text = $raw.Substring(0, $idx)
    $json = $null
    try { $json = $text | ConvertFrom-Json } catch { }
    return [pscustomobject]@{ Code = $code; Text = $text; Json = $json }
}

function Check([string]$Name, [bool]$Ok, [string]$Detail) {
    if ($Ok) { $script:pass++; $script:lines += ("PASS  $Name  $Detail") }
    else { $script:fail++; $script:lines += ("FAIL  $Name  $Detail") }
}

$rand = Get-Random -Minimum 1000 -Maximum 9999

# TC-01 登录 admin
$r = Call 'POST' '/api/auth/login' $null @{ username = 'admin'; password = 'admin123' }
Check 'TC-01 登录 admin' ($r.Code -eq 200 -and $r.Json.code -eq 0) ("http=$($r.Code) code=$($r.Json.code)")
$admin = $r.Json.data.token

# TC-02 未登录访问
$r = Call 'GET' '/api/snippets' $null $null
Check 'TC-02 未登录访问 401' ($r.Code -eq 401) ("http=$($r.Code)")

# TC-03 新建片段
$r = Call 'POST' '/api/snippets' $admin @{
    title = '中文标点替换工具'; language = 'python'
    code = "def to_en_punct(text):`n    table = str.maketrans('，。；：！？', ',.;:!?')`n    return text.translate(table)`n"
    description = ''; visibility = 'public'
    tags = @('字符串处理', '文本清洗')
}
$ok = ($r.Code -eq 200 -and $r.Json.code -eq 0 -and $r.Json.data.id -gt 0)
Check 'TC-03 新建片段' $ok ("http=$($r.Code) id=$($r.Json.data.id)")
$sid = $r.Json.data.id

# TC-04 缺少标题
$r = Call 'POST' '/api/snippets' $admin @{ title = ''; code = 'x = 1' }
Check 'TC-04 缺少标题 400' ($r.Code -eq 400) ("http=$($r.Code) msg=$($r.Json.msg)")

# TC-05 密钥拦截 + force
$r = Call 'POST' '/api/snippets' $admin @{ title = '带密钥的代码'; language = 'java'; code = 'String password = "abc12345678";'; tags = @('测试') }
Check 'TC-05a 密钥拦截 409' ($r.Code -eq 409) ("http=$($r.Code)")
$r = Call 'POST' '/api/snippets' $admin @{ title = '带密钥的代码'; language = 'java'; code = 'String password = "abc12345678";'; tags = @('测试'); force = $true }
Check 'TC-05b force 保存成功' ($r.Code -eq 200 -and $r.Json.code -eq 0) ("http=$($r.Code)")

# TC-06 编辑与版本
$r = Call 'PUT' "/api/snippets/$sid" $admin @{ title = '中文标点替换工具 v2'; language = 'python'; code = "def to_en_punct(text):`n    return text.translate(str.maketrans('，。；：！？', ',.;:!?'))`n"; description = 'v2'; visibility = 'public'; tags = @('字符串处理') }
$r2 = Call 'GET' "/api/snippets/$sid/versions" $admin $null
Check 'TC-06 编辑生成新版本' ($r.Code -eq 200 -and $r2.Json.data.Count -ge 2) ("versions=$($r2.Json.data.Count)")

# TC-07 回滚
$r = Call 'POST' "/api/snippets/$sid/versions/1/rollback" $admin $null
$r2 = Call 'GET' "/api/snippets/$sid" $admin $null
Check 'TC-07 回滚到 v1' ($r.Code -eq 200 -and $r2.Json.data.code -match 'str\.maketrans\(') ("http=$($r.Code)")

# TC-08/09/10 三种检索
$r = Call 'GET' '/api/search?q=%E6%A0%87%E7%82%B9&mode=keyword&topK=5' $admin $null
Check 'TC-08 关键词检索' ($r.Code -eq 200 -and $r.Json.data.items.Count -ge 1) ("items=$($r.Json.data.items.Count)")
$r = Call 'GET' '/api/search?q=%E6%8A%8A%E6%96%87%E6%9C%AC%E9%87%8C%E7%9A%84%E4%B8%AD%E6%96%87%E6%A0%87%E7%82%B9%E6%8D%A2%E6%88%90%E8%8B%B1%E6%96%87&mode=semantic&topK=5' $admin $null
Check 'TC-09 语义检索' ($r.Code -eq 200 -and $r.Json.data.items.Count -ge 1) ("items=$($r.Json.data.items.Count)")
$r = Call 'GET' '/api/search?q=%E4%B8%AD%E6%96%87%E6%A0%87%E7%82%B9%E6%9B%BF%E6%8D%A2&mode=hybrid&topK=5' $admin $null
Check 'TC-10 混合检索' ($r.Code -eq 200 -and $r.Json.data.items.Count -ge 1) ("items=$($r.Json.data.items.Count) degraded=$($r.Json.data.degraded)")

# TC-12 AI 预览标注
$r = Call 'POST' '/api/ai/annotate' $admin @{ code = "def add(a, b):`n    return a + b`n"; language = 'python' }
Check 'TC-12 AI 标注（预览）' ($r.Code -eq 200 -and $r.Json.data.summary.Length -gt 0) ("source=$($r.Json.data.source) summary=$($r.Json.data.summary)")

# TC-14 AI 解释 / 优化
$r = Call 'POST' '/api/ai/explain' $admin @{ snippetId = $sid }
Check 'TC-14a AI 解释' ($r.Code -eq 200 -and $r.Json.data.result.Length -gt 10) ("degraded=$($r.Json.data.degraded) tokens=$($r.Json.data.tokens)")
$r = Call 'POST' '/api/ai/optimize' $admin @{ snippetId = $sid }
Check 'TC-14b AI 优化建议' ($r.Code -eq 200 -and $r.Json.data.result.Length -gt 10) ("tokens=$($r.Json.data.tokens)")

# TC-16 评论
$r = Call 'POST' "/api/snippets/$sid/comments" $admin @{ content = '自动化测试评论' }
Check 'TC-16 评论' ($r.Code -eq 200 -and $r.Json.code -eq 0) ("http=$($r.Code)")

# TC-17 已验证标记
$r = Call 'POST' "/api/snippets/$sid/verify" $admin $null
Check 'TC-17 标记已验证' ($r.Code -eq 200 -and $r.Json.data.verified -eq $true) ("verified=$($r.Json.data.verified)")

# TC-18 一键复用
$before = (Call 'GET' "/api/snippets/$sid" $admin $null).Json.data.refCount
$r = Call 'POST' "/api/snippets/$sid/copy" $admin $null
$after = (Call 'GET' "/api/snippets/$sid" $admin $null).Json.data.refCount
Check 'TC-18 一键复用 refCount+1' ($r.Code -eq 200 -and $after -eq ($before + 1)) ("$before -> $after")

# TC-19 置顶
$r = Call 'POST' "/api/snippets/$sid/pin" $admin $null
Check 'TC-19 置顶' ($r.Code -eq 200 -and $r.Json.data.pinned -eq $true) ("pinned=$($r.Json.data.pinned)")

# TC-20 权限隔离：另一个用户看不到 admin 的私有片段
$r = Call 'POST' '/api/auth/register' $null @{ username = "t$rand"; password = '123456'; email = "t$rand@test.local" }
$u = $r.Json.data.id
$r = Call 'POST' '/api/auth/login' $null @{ username = "t$rand"; password = '123456' }
$utok = $r.Json.data.token
$r = Call 'POST' '/api/snippets' $admin @{ title = '私有片段'; code = 'private_secret_value = 1'; visibility = 'private'; tags = @('私有') }
$privId = $r.Json.data.id
$r = Call 'GET' "/api/snippets/$privId" $utok $null
Check 'TC-20 私有片段对他人 404' ($r.Code -eq 404) ("http=$($r.Code)")

# TC-21 团队共享
$r = Call 'POST' '/api/teams' $admin @{ name = "测试团队$rand" }
$teamId = $r.Json.data.id; $invite = $r.Json.data.invite_code
$r = Call 'POST' '/api/teams/join' $utok @{ inviteCode = $invite }
Check 'TC-21a 凭邀请码加入团队' ($r.Code -eq 200) ("http=$($r.Code)")
$r = Call 'POST' '/api/snippets' $admin @{ title = '团队共享片段'; code = 'team_code();'; visibility = 'team'; teamId = $teamId; tags = @('团队') }
$teamSnip = $r.Json.data.id
$r = Call 'GET' "/api/snippets/$teamSnip" $utok $null
Check 'TC-21b 团队成员可见 team 片段' ($r.Code -eq 200 -and $r.Json.code -eq 0) ("http=$($r.Code)")

# TC-22 导出
$r = Call 'GET' "/api/snippets/$sid/export?format=md" $admin $null
Check 'TC-22a 导出 Markdown' ($r.Code -eq 200 -and $r.Text -match '# .*中文标点') ("len=$($r.Text.Length)")
$r = Call 'GET' "/api/snippets/$sid/export?format=json" $admin $null
Check 'TC-22b 导出 JSON' ($r.Code -eq 200 -and $r.Text -match '"title"') ("len=$($r.Text.Length)")

# TC-23 标签列表
$r = Call 'GET' '/api/snippets/tags/all' $admin $null
Check 'TC-23 标签列表' ($r.Code -eq 200 -and $r.Json.data.Count -ge 1) ("tags=$($r.Json.data.Count)")

# TC-11 异步 AI 标注（新建后等待）
$r = Call 'POST' '/api/snippets' $admin @{ title = '待 AI 标注的片段'; language = ''; code = "def mul(a, b):`n    return a * b`n"; visibility = 'public'; tags = @() }
$aiId = $r.Json.data.id
# 异步标注要等模型返回，最多等 30 秒（每 2 秒查一次）
$st = 'pending'; $desc = ''
for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    $r = Call 'GET' "/api/snippets/$aiId" $admin $null
    $st = $r.Json.data.status
    $desc = [string]$r.Json.data.description
    if ($st -eq 'active' -and $desc.Length -gt 0) { break }
}
Check 'TC-11 保存后异步 AI 标注' ($st -eq 'active' -and $desc.Length -gt 0) ("status=$st desc=$desc")

$script:lines | ForEach-Object { Write-Host $_ }
Write-Host ""
Write-Host ("PASS={0}  FAIL={1}" -f $script:pass, $script:fail)
