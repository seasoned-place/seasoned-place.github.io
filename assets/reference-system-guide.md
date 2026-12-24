# Preseasoned-SLAM

Preseasoned-SLAM is the reference system of the **Seasoned Place** benchmark for its two conventional tasks (CT).
A *session* is one RGB-D recording of a place; the benchmark records each place many times over weeks.
The system has two parts: **semantic SLAM** maps one session, and the **cross-session matcher** compares two of them.

The input to semantic SLAM is one session of RGB-D measurements. Its outputs are a camera trajectory and a session map.

| Part | Task | Input | Output |
|---|---|---|---|
| Semantic SLAM | CT1 Semantic SLAM and mapping | the RGB-D frames of one session (and its camera poses, in the mapping setting) | a map of object instances (and the camera poses, in the SLAM setting) |
| Cross-session matcher | CT2: cross-session change | the maps of two sessions | which instances are the same object, and which moved, were removed or were added |

This code differs from the paper's runs in three points (see [Differences from the paper](#differences-from-the-paper)),
so its numbers differ from the paper's tables.

## Installation

Linux, one CUDA GPU with 24 GB of memory, Python 3.11.

```bash
conda create -n preseasoned python=3.11 && conda activate preseasoned
pip install torch==2.13.0 torchvision==0.28.0 --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements.txt
pip install -e .
```

## Weights

Semantic SLAM loads six weight files from `semantic_slam/weights/`:

| File | Model | Used for |
|---|---|---|
| `yoloe-26x-seg.pt` | YOLOE-26x-seg | object masks |
| `mobileclip2_b.ts` | MobileCLIP2-B text model | YOLOE's class names |
| `dedode_detector_L_v2.pth` | DeDoDe detector L | keypoints |
| `dedode_descriptor_B.pth` | DeDoDe descriptor B | keypoint descriptors |
| `naflexvit_base_patch16_siglip.v2_webli.safetensors` | SigLIP 2 image model | open-vocabulary features of objects |
| `dinov3_vits16plus_pretrain_lvd1689m-4057cbaa.pth` | DINOv3 ViT-S+/16 | dense image features |

The first five download with

```bash
bash semantic_slam/scripts/download_weights.sh
```

The DINOv3 file needs an access request: request it at
[Meta's DINOv3 page](https://ai.meta.com/resources/models-and-libraries/dinov3-downloads/), then put it in
`semantic_slam/weights/`.

Two more models download themselves from Hugging Face on the first run: the SigLIP 2 text model (semantic
SLAM) and DINOv3 ViT-L/16 (cross-session matcher).

## Data and outputs

Put the dataset, or a link to each place folder, in `data/`. Every output goes to `outputs/`.

```
data/
├── office/               DAY_xx/EVENT_yy_<name>/...
└── conference_room/      WEEK_xx/EVENT_yy_<code>/...
outputs/
├── semantic_slam/            one run folder per session (step 1)
├── cross_session_matcher/    preparation files and matching results (step 2)
└── benchmark/                the outputs in the benchmark's format (step 3)
```

## Run

**1. Semantic SLAM and mapping (CT1).**

```bash
cd semantic_slam
for EVENT in EVENT_03_MEAL EVENT_04_CLEANUP; do python scripts/run_semantic_slam.py --config configs/office.yaml --event DAY_03/$EVENT --run-name DAY_03_$EVENT; done
```

This writes one run folder per session, `outputs/semantic_slam/DAY_03_EVENT_03_MEAL/` and
`outputs/semantic_slam/DAY_03_EVENT_04_CLEANUP/`. Name each run after its session, with `/` replaced
by `_`: the matcher finds the runs by these names.

CT1 has two settings, which differ in where the camera poses come from:

| Setting | Camera poses | Option |
|---|---|---|
| SLAM (default) | estimated from the frames | |
| Mapping | read from the dataset | `--set trajectory=given` |

In the SLAM setting the system still takes the dataset's pose of the first frame, which the benchmark provides.
It puts the maps of all sessions of a place in one frame, where the matcher starts aligning two maps.

Other configs: `conference_room.yaml`, and `*_online.yaml` for the online version, in which the frames
arrive in real time at 30 fps.

**2. Match the sessions (CT2).**

`cross_session_matcher/sessions.txt` lists the run names of one place in time order. It holds the two runs of step 1,
a pair of the benchmark; edit it to list your own runs. Then:

```bash
cd cross_session_matcher
python scripts/prepare_sessions.py    # once per session
python scripts/run_matching.py        # every pair of sessions in the list
```

**3. Export for the benchmark.**

```bash
cd semantic_slam && python scripts/export_outputs.py
cd ../cross_session_matcher && python scripts/export_outputs.py --pair-set <ct_set.yaml>
```

`<ct_set.yaml>` is the list of CT2 pairs in the benchmark's evaluation code, which scores the outputs in
`outputs/benchmark/`. The evaluation code is released with the benchmark, not in this repository.

## How it works

**Semantic SLAM** builds a map of object instances while it tracks the camera.

| Component | What it does |
|---|---|
| Per-frame perception | finds the object masks of each frame, and extracts keypoints and image features |
| Tracking | estimates the camera pose, assigns the masks to the instances of the map, and refines the pose with them |
| Local mapping | at each keyframe, optimizes recent poses and landmarks together, and merges duplicate instances |
| Loop closure | corrects the drift when the camera returns to a place it has seen |

**Cross-session matcher** compares the maps of two sessions of the same place.

| Component | What it does |
|---|---|
| Per-session preparation | goes back to the frames once per session, and computes features and a dense point cloud of each instance |
| Map alignment | aligns the two maps |
| Object association | finds which instances of the two maps are the same object |
| Scene delta estimation | estimates how each matched instance moved, and reports the moved, removed and added ones |

The code has one folder per component, with the names of the paper (Sec. 4 and supplementary D), which explains each
of them in detail.

## Differences from the paper

- **Tracking recovery.** One recovery step of the pose estimation is solved with GTSAM.
- **Matcher poses.** The matcher uses the camera poses after all corrections of the semantic SLAM.
- **Matcher features.** The matcher uses full DINOv3 patch features, without the PCA of the paper.

## License

The code is released under the MIT License. The models it uses keep their own licenses:

| Model | License |
|---|---|
| YOLOE-26 and the Ultralytics code | AGPL-3.0 |
| MobileCLIP2-B text model | Apple ML Research Model Terms of Use |
| DINOv3 ViT-S+/16 and ViT-L/16 | DINOv3 License |
| DeDoDe | MIT |
| SigLIP 2 | Apache-2.0 |

If you distribute this code together with Ultralytics (for example in one container image), the AGPL-3.0 applies.
