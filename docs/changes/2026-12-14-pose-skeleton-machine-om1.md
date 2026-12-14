# OM1 · Pose control's Skeleton runs on a worker machine big enough for DWPose (2026-12-14)

**What he saw.** A Pose control try (Control = Skeleton, run fa008f2f, 14:15Z) failed after 22 minutes with "Skeleton
didn't work: The server stopped while this step was running. Run it again."

**What happened (Trigger.dev traces + workflow_steps, checked 14:4xZ).** The Pose control recipe set no machine, so
its task ran on Trigger's default small-1x (0.5 GB). The Skeleton step (the media node's `still`: driver.py, DWPose on
onnxruntime + OpenCV over the full picture) needs more memory than that. Every Skeleton step run so far (7, from
12:54Z) was killed on its first attempt (TASK_PROCESS_OOM_KILLED, once "stopped by a kill signal"). The step row stayed
`running`, so Trigger's retry waited out the step's 600 s claim. Then the step ran again, usually on medium-1x after
the out-of-memory retry, in ≈ 5 s. Two runs (626567f5, fa008f2f) used up the step's one retry and the task's three
attempts and failed. It was not a deploy: those tasks ran on worker version 20261214.30 throughout (.31 went live
14:35Z, and a running task keeps its version).

**The change.** `Recipe.machine` may also be a function of the run's inputs, read at createRun (a batch item: from its
own inputs). The Pose control recipe asks for medium-1x when its Control is in `POSE_STILL_CONTROLS` (`skeleton`).
Depth map, Previs and Room only only wait on Atlas and stay on small-1x. A fixed machine (the reel's small-2x) and a
caller's `params.machine` behave as before.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · character-swap:golden all · workflows:worker:golden all ·
workflows:golden: the 3 new OM1 checks pass. It still stops later at C6 deletePreset (`admin.rpc is not a function`):
that crash is already on main and not from this change. No paid run. Not walked logged in (cloud thread).

**Not done (offered).** When a task dies in the middle of an instant step, its retry still waits the step's whole
claim (600 s for the Skeleton, 900 s for Motion control's driver). A task attempt could recognise its own earlier
attempt's claim and retry the step at once.
