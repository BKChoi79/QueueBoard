using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace QueueBoardApp;

/// <summary>
/// Lightweight snapshot of a claimed queued card.
/// </summary>
public sealed record QueuedJob(string Id, string Title, string Prompt, string Project, string Access, string Engine = "gemini");

/// <summary>
/// Background worker that immediately wakes up and executes queued cards using Antigravity CLI (agy.exe).
/// </summary>
public sealed class BoardWorker : IDisposable
{
    private const int k_PollIntervalMs = 3000;
    private const int k_JobTimeoutMs = 300000;
    private const int k_MaxConcurrentJobs = 10;

    private readonly BoardStore _store;
    private readonly SemaphoreSlim _wakeSignal = new(0, 1);
    private readonly SemaphoreSlim _slots = new(k_MaxConcurrentJobs, k_MaxConcurrentJobs);
    private readonly CancellationTokenSource _cts = new();
    private int _workerSeq;
    private Task? _workerTask;

    /// <summary>
    /// Creates a new background worker attached to the specified store.
    /// </summary>
    public BoardWorker(BoardStore store)
    {
        _store = store;
        _store.OnChanged += Wake;
    }

    /// <summary>
    /// Starts the background worker loop.
    /// </summary>
    public void Start()
    {
        _store.RecoverStuckDoingJobs();
        _workerTask = Task.Run(() => RunLoopAsync(_cts.Token));
    }

    /// <summary>
    /// Wakes the worker immediately to check for newly queued cards.
    /// </summary>
    public void Wake()
    {
        if (_wakeSignal.CurrentCount == 0)
        {
            try
            {
                _wakeSignal.Release();
            }
            catch (ObjectDisposedException)
            {
            }
        }
    }

    /// <summary>
    /// Stops the worker loop and releases resources.
    /// </summary>
    public void Dispose()
    {
        _store.OnChanged -= Wake;
        _cts.Cancel();
        Wake();
        _cts.Dispose();
        _wakeSignal.Dispose();
    }

    private async Task RunLoopAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            if (_slots.CurrentCount > 0)
            {
                QueuedJob? job = _store.TryClaimNextQueued(k_MaxConcurrentJobs);
                if (job != null)
                {
                    await _slots.WaitAsync(token).ConfigureAwait(false);
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            await ExecuteJobAsync(job, token).ConfigureAwait(false);
                        }
                        finally
                        {
                            _slots.Release();
                            Wake();
                        }
                    }, token);
                    continue;
                }
            }

            try
            {
                await _wakeSignal.WaitAsync(k_PollIntervalMs, token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task ExecuteJobAsync(QueuedJob job, CancellationToken token)
    {
        if (string.Equals(job.Engine, "codex", StringComparison.OrdinalIgnoreCase))
        {
            await ExecuteCodexJobAsync(job, token).ConfigureAwait(false);
            return;
        }

        string? agy = BoardStore.FindAgyPath();
        if (agy == null)
        {
            _store.FinishJob(job.Id, null, "Antigravity CLI (agy.exe)가 설치되어 있지 않아요.");
            return;
        }

        string mode = string.Equals(job.Access, "write", StringComparison.OrdinalIgnoreCase)
            ? "accept-edits"
            : "plan";
        string promptText = BuildApprovedPrompt(job);
        GitSnapshot preSnap = CaptureGitSnapshot(job.Project);

        ProcessStartInfo psi = new()
        {
            FileName = agy,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("--print");
        psi.ArgumentList.Add(promptText);
        psi.ArgumentList.Add("--output-format");
        psi.ArgumentList.Add("text");
        psi.ArgumentList.Add("--mode");
        psi.ArgumentList.Add(mode);

        if (!string.IsNullOrWhiteSpace(job.Project) && Directory.Exists(job.Project))
        {
            psi.WorkingDirectory = job.Project;
            psi.ArgumentList.Add("--add-dir");
            psi.ArgumentList.Add(job.Project);
        }

        try
        {
            using Process proc = new() { StartInfo = psi };
            proc.Start();
            int workerNum = Interlocked.Increment(ref _workerSeq);
            string agentName = $"Gemini Worker #{workerNum} (PID {proc.Id})";
            _store.UpdateJobProgress(job.Id, agentName, null, "실행 중 · 요청 분석");

            StringBuilder stdoutBuf = new();
            DateTime lastUpdate = DateTime.UtcNow;

            Task stdoutTask = Task.Run(async () =>
            {
                string? line;
                while ((line = await proc.StandardOutput.ReadLineAsync(token).ConfigureAwait(false)) != null)
                {
                    stdoutBuf.AppendLine(line);
                    string trimmed = line.Trim();
                    if (!string.IsNullOrEmpty(trimmed) && (DateTime.UtcNow - lastUpdate).TotalMilliseconds >= 800)
                    {
                        string snippet = trimmed.Length > 72 ? trimmed[..72] + "…" : trimmed;
                        _store.UpdateJobProgress(job.Id, agentName, null, snippet);
                        lastUpdate = DateTime.UtcNow;
                    }
                }
            }, token);

            Task<string> stderrTask = proc.StandardError.ReadToEndAsync(token);

            // Periodic elapsed heartbeat without fabricating fake percentages
            using CancellationTokenSource heartbeatCts = CancellationTokenSource.CreateLinkedTokenSource(token);
            DateTime startedAt = DateTime.UtcNow;
            Task heartbeatTask = Task.Run(async () =>
            {
                while (!heartbeatCts.Token.IsCancellationRequested && !proc.HasExited)
                {
                    try { await Task.Delay(3000, heartbeatCts.Token).ConfigureAwait(false); }
                    catch (OperationCanceledException) { break; }
                    if (proc.HasExited) break;
                    int elapsedSec = (int)(DateTime.UtcNow - startedAt).TotalSeconds;
                    if ((DateTime.UtcNow - lastUpdate).TotalSeconds >= 2.8)
                    {
                        _store.UpdateJobProgress(job.Id, agentName, null, $"실행 중 ({elapsedSec}초 경과)");
                        lastUpdate = DateTime.UtcNow;
                    }
                }
            }, heartbeatCts.Token);

            using CancellationTokenSource timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeoutCts.CancelAfter(k_JobTimeoutMs);

            try
            {
                await proc.WaitForExitAsync(timeoutCts.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                heartbeatCts.Cancel();
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }

                string reason = token.IsCancellationRequested
                    ? "앱 종료로 작업이 중단되었어요."
                    : "작업 시간이 초과되었어요(5분).";
                _store.FinishJob(job.Id, null, reason);
                return;
            }

            heartbeatCts.Cancel();
            await stdoutTask.ConfigureAwait(false);
            string stdout = stdoutBuf.ToString().Trim();
            string stderr = (await stderrTask.ConfigureAwait(false)).Trim();

            _store.UpdateJobProgress(job.Id, agentName, null, "결과 검증 중");
            VerifyAndFinishJob(job, preSnap, proc.ExitCode, stdout, stderr);
        }
        catch (Exception ex)
        {
            _store.FinishJob(job.Id, null, ex.Message);
        }
    }

    private async Task ExecuteCodexJobAsync(QueuedJob job, CancellationToken token)
    {
        string? codex = BoardStore.FindCodexPath();
        if (codex == null)
        {
            _store.FinishJob(job.Id, null, "Codex CLI가 설치되어 있지 않아요.");
            return;
        }

        string promptText = BuildApprovedPrompt(job);
        GitSnapshot preSnap = CaptureGitSnapshot(job.Project);
        string sandbox = string.Equals(job.Access, "write", StringComparison.OrdinalIgnoreCase)
            ? "--sandbox workspace-write"
            : "--sandbox read-only";
        bool isBatch = codex.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase)
                       || codex.EndsWith(".bat", StringComparison.OrdinalIgnoreCase);

        ProcessStartInfo psi = new()
        {
            FileName = isBatch ? "cmd.exe" : codex,
            Arguments = isBatch
                ? $"/d /s /c \"\"{codex}\" exec {sandbox} -\""
                : $"exec {sandbox} -",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = new UTF8Encoding(false),
            StandardErrorEncoding = new UTF8Encoding(false),
            UseShellExecute = false,
            CreateNoWindow = true
        };

        if (!string.IsNullOrWhiteSpace(job.Project) && Directory.Exists(job.Project))
        {
            psi.WorkingDirectory = job.Project;
        }

        try
        {
            using Process proc = new() { StartInfo = psi };
            proc.Start();
            await proc.StandardInput.WriteLineAsync(promptText).ConfigureAwait(false);
            proc.StandardInput.Close();

            Task<string> stdoutTask = proc.StandardOutput.ReadToEndAsync(token);
            Task<string> stderrTask = proc.StandardError.ReadToEndAsync(token);

            using CancellationTokenSource timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeoutCts.CancelAfter(k_JobTimeoutMs);

            try
            {
                await proc.WaitForExitAsync(timeoutCts.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }

                string reason = token.IsCancellationRequested
                    ? "앱 종료로 작업이 중단되었어요."
                    : "작업 시간이 초과되었어요(5분).";
                _store.FinishJob(job.Id, null, reason);
                return;
            }

            string stdout = (await stdoutTask.ConfigureAwait(false)).Trim();
            string stderr = (await stderrTask.ConfigureAwait(false)).Trim();
            VerifyAndFinishJob(job, preSnap, proc.ExitCode, stdout, stderr);
        }
        catch (Exception ex)
        {
            _store.FinishJob(job.Id, null, ex.Message);
        }
    }

    private static string BuildApprovedPrompt(QueuedJob job)
    {
        string body = string.IsNullOrWhiteSpace(job.Prompt) ? job.Title : job.Prompt;
        string accessNote = string.Equals(job.Access, "write", StringComparison.OrdinalIgnoreCase)
            ? "파일 수정 권한(write)이 승인되었습니다."
            : "읽기 전용(read) 조사·분석 권한입니다. 파일을 수정하지 마세요.";
        return $"[QueueBoard 승인된 실행] 이 작업은 보드에서 이미 승인되었습니다. 승인 대기로 중단하지 말고 요청된 작업을 즉시 수행하세요. ({accessNote})\n완료 후 마지막에 반드시 '이렇게 고쳤습니다:' 형식으로 변경 내용 2~3줄과 사용자가 확인할 포인트를 간략히 한국어로 출력하세요.\n\n{body}";
    }

    private void VerifyAndFinishJob(QueuedJob job, GitSnapshot preSnap, int exitCode, string stdout, string stderr)
    {
        GitSnapshot postSnap = CaptureGitSnapshot(job.Project);
        List<string> changedFiles = new();
        if (postSnap.IsGitRepo)
        {
            foreach ((string path, string hash) in postSnap.FileHashes)
            {
                if (!preSnap.FileHashes.TryGetValue(path, out string? preHash) || !string.Equals(preHash, hash, StringComparison.Ordinal))
                {
                    changedFiles.Add(path);
                }
            }

            changedFiles.Sort(StringComparer.OrdinalIgnoreCase);
        }

        bool isReadOnly = !string.Equals(job.Access, "write", StringComparison.OrdinalIgnoreCase);
        string reasonKey = "awaiting_user_review";
        string reasonLabel = "최종 확인 대기";
        string? errorMsg = null;

        if (exitCode != 0)
        {
            reasonKey = "execution_error";
            reasonLabel = "오류 확인";
            errorMsg = string.IsNullOrWhiteSpace(stderr) ? $"{job.Engine} 종료 코드: {exitCode}" : stderr;
        }
        else if (isReadOnly && changedFiles.Count > 0)
        {
            reasonKey = "unexpected_write";
            reasonLabel = "오류 확인";
            errorMsg = $"읽기 전용(read) 작업에서 파일 {changedFiles.Count}개가 변경되었습니다.";
        }
        else if (string.IsNullOrWhiteSpace(stdout) && changedFiles.Count == 0)
        {
            reasonKey = "empty_output";
            reasonLabel = "오류 확인";
            errorMsg = "CLI가 종료되었으나 출력 결과와 변경 파일이 모두 비어 있습니다.";
        }
        else if (changedFiles.Count == 0 && LooksLikeUnexecutedResponse(stdout))
        {
            reasonKey = "not_executed";
            reasonLabel = "오류 확인";
            errorMsg = "승인된 작업이지만 실제 실행 대신 승인 대기/미실행 응답이 반환되었습니다.";
        }

        List<string> checklist = new()
        {
            $"실행 경로: {job.Project}",
            $"엔진 / 권한: {job.Engine} / {job.Access} (종료 코드 {exitCode})"
        };

        if (postSnap.IsGitRepo)
        {
            if (changedFiles.Count == 0)
            {
                checklist.Add(isReadOnly ? "변경 파일: 없음 (읽기 전용 정상)" : "변경 파일: 없음 (no-op 또는 보고서 전용)");
            }
            else
            {
                int showCount = Math.Min(10, changedFiles.Count);
                string fileList = string.Join(", ", changedFiles.Take(showCount));
                string extra = changedFiles.Count > showCount ? $" 외 {changedFiles.Count - showCount}개" : "";
                checklist.Add($"변경 파일 ({changedFiles.Count}개): {fileList}{extra}");
            }
        }
        else
        {
            checklist.Add("Git 저장소 아님 — 출력 요약 기준으로 검증됨");
        }

        if (errorMsg != null)
        {
            checklist.Add($"검증 사유: {errorMsg}");
        }
        else
        {
            checklist.Add("결과 요약과 변경 내역을 확인한 뒤 완료 처리해 주세요.");
        }

        string finalResult = stdout;
        if (string.IsNullOrWhiteSpace(finalResult) && changedFiles.Count > 0)
        {
            string shortList = string.Join(", ", changedFiles.Take(5));
            string extra = changedFiles.Count > 5 ? $" 외 {changedFiles.Count - 5}개" : "";
            finalResult = $"이렇게 고쳤습니다: {shortList}{extra} 파일을 수정했습니다.\n변경된 화면과 동작이 정상인지 확인해 주세요.";
        }

        _store.FinishJobWithVerification(
            job.Id,
            finalResult,
            errorMsg,
            reasonKey,
            reasonLabel,
            checklist,
            changedFiles,
            job.Project);
    }

    private static bool LooksLikeUnexecutedResponse(string stdout)
    {
        if (string.IsNullOrWhiteSpace(stdout) || stdout.Length > 800)
        {
            return false;
        }

        string lower = stdout.ToLowerInvariant();
        return lower.Contains("승인 대기")
               || lower.Contains("수정 안 함")
               || lower.Contains("승인이 필요")
               || lower.Contains("awaiting approval")
               || lower.Contains("waiting for approval");
    }

    private sealed record GitSnapshot(bool IsGitRepo, Dictionary<string, string> FileHashes);

    private static GitSnapshot CaptureGitSnapshot(string workDir)
    {
        Dictionary<string, string> hashes = new(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(workDir) || !Directory.Exists(workDir))
        {
            return new GitSnapshot(false, hashes);
        }

        try
        {
            using Process proc = new()
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = "git",
                    Arguments = "status --porcelain=v1 -z",
                    WorkingDirectory = workDir,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }
            };
            proc.Start();
            string output = proc.StandardOutput.ReadToEnd();
            if (!proc.WaitForExit(5000) || proc.ExitCode != 0)
            {
                return new GitSnapshot(false, hashes);
            }

            string[] entries = output.Split('\0', StringSplitOptions.RemoveEmptyEntries);
            int count = 0;
            foreach (string entry in entries)
            {
                if (entry.Length < 4) continue;
                string relPath = entry[3..].Trim();
                if (string.IsNullOrWhiteSpace(relPath)) continue;
                string fullPath = Path.Combine(workDir, relPath);
                hashes[relPath] = ComputeQuickFileHash(fullPath);
                if (++count >= 200) break;
            }

            return new GitSnapshot(true, hashes);
        }
        catch
        {
            return new GitSnapshot(false, hashes);
        }
    }

    private static string ComputeQuickFileHash(string fullPath)
    {
        try
        {
            if (!File.Exists(fullPath)) return "DELETED";
            FileInfo info = new(fullPath);
            if (info.Length > 5 * 1024 * 1024) return $"SIZE:{info.Length}:{info.LastWriteTimeUtc.Ticks}";
            using FileStream fs = File.OpenRead(fullPath);
            byte[] hash = SHA256.HashData(fs);
            return Convert.ToHexString(hash);
        }
        catch
        {
            return "UNREADABLE";
        }
    }
}
