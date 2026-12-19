use serde_json::json;
use std::{collections::BTreeMap, hint::black_box, time::Instant};
use tessera_slice::{Facts, Node, Patch, Player, Scene};

const PROGRAM: &str = include_str!("../../out/program.json");

fn list(count: usize) -> Scene {
    let rows: Vec<_> = (0..count).map(|i| json!({
        "id": format!("row:{i}"),
        "rules": [
            {"all": [], "set": {"box":[0,44*i,180,44], "fill":"brand", "text":format!("Row {i}"),
                "motion":{"scale":{"ms":100,"bezier":[0,0,1,1]}}}},
            {"all":[format!("hover:{i}")], "set":{"scale":1.1}}
        ]
    })).collect();
    Scene::load(&json!({
        "version":3,
        "layouts":[{"minHeight":0,"shortBelow":0,"flags":[]}],
        "palettes":{"a":{"brand":"#102030","text":"#000000"},"b":{"brand":"#203040","text":"#ffffff"}},
        "slots":rows
    }).to_string())
}

fn facts() -> Facts {
    Facts {
        palette: "a".into(),
        ..Default::default()
    }
}

fn empty(p: &Patch) {
    assert!(p.put.is_empty() && p.remove.is_empty() && p.sample.is_empty());
    assert_eq!(p.work, Default::default());
}

#[test]
fn palette_drag_and_one_hover_on_long_lists() {
    let mut budget = None;
    for n in [10, 1000, 10000] {
        let mut scene = list(n);
        let first = scene.advance(0., 880., 584., facts(), false);
        assert!(first.reset);
        assert_eq!(first.put.len(), n);
        assert!(!scene.update_palette("a", &[("brand", 0), ("unknown", 1)]));
        assert_eq!(scene.palette()["brand"], 0x102030ff);
        assert!(scene.update_palette("a", &[("brand", 0x102030ff)]));
        let idle = scene.advance(1., 880., 584., facts(), false);
        empty(&idle);
        assert!(idle.palette.is_none());

        // Fixed role count and fixed-width integer values. Time includes serialization.
        let start = Instant::now();
        let mut bytes = 0;
        for i in 1..=200 {
            let rgba = 0x102030ff + i * 256;
            assert!(scene.update_palette("a", &[("brand", rgba)]));
            let patch = scene.advance(1. + i as f64, 880., 584., facts(), false);
            empty(&patch);
            let table = patch.palette.as_ref().unwrap();
            assert_eq!(table.revision, i as u64 + 1);
            assert_eq!(table.colors["brand"], rgba);
            bytes += black_box(serde_json::to_vec(&patch).unwrap()).len();
        }
        let elapsed = start.elapsed();
        eprintln!(
            "{n:5} rows, 200 palette updates: {bytes} bytes, {:?}/update",
            elapsed / 200
        );
        assert_eq!(*budget.get_or_insert(bytes), bytes);
        let last = scene.nodes().last().unwrap();
        assert_eq!(last.fill.resolve(scene.palette()), 0x102030ff + 200 * 256);

        let hover = || Facts {
            flags: [format!("hover:{}", n - 1)].into(),
            ..facts()
        };
        let start = scene.advance(205., 880., 584., hover(), false);
        assert_eq!((start.work.rules, start.work.visited), (1, 1));
        assert!(start.more);
        let mid = scene.advance(255., 880., 584., hover(), false);
        assert_eq!((mid.work.rules, mid.work.visited), (0, 1));
        assert!(mid.put.is_empty() && mid.remove.is_empty() && mid.palette.is_none());
        assert_eq!(mid.sample.len(), 1);
        assert_eq!(mid.sample[0].slot, n - 1);
        assert!((mid.sample[0].scale - 1.05).abs() < 0.001);
        assert!(!scene.advance(310., 880., 584., hover(), false).more);
        empty(&scene.advance(311., 880., 584., hover(), false));
    }
}

fn node<'a>(player: &'a Player, id: &str) -> &'a Node {
    player.scene.nodes().find(|n| n.id == id).unwrap()
}

#[test]
fn measured_targets_drive_dependents_without_refolding_rules() {
    let mut player = Player::load(PROGRAM);
    player.step(0., 880., 584., "");
    player.step(1., 880., 584., "click:keyboard");
    let glide = player.step(81., 880., 584., "");
    let marker = node(&player, "indicator").slot;
    assert_eq!(glide.work.rules, 0);
    assert!(glide.put.is_empty());
    assert!(glide.sample.iter().any(|pose| pose.slot == marker));
    player.step(2000., 880., 584., "");
    let anchor = "anchor:keyboard";
    let rest = node(&player, "indicator").y;
    assert!(!player.scene.measure("unknown", None));
    assert!(!player.scene.measure(anchor, Some([0., f64::NAN, 0., 0.])));
    let rect = Some([12., 202., 180., 50.]);
    assert!(player.scene.measure(anchor, rect));
    let before = player.step(2010., 880., 584., "");
    assert_eq!(before.work.rules, 0);
    assert!(before.more && before.work.visited < 10);
    assert_eq!(node(&player, "indicator").y, rest);
    let mid = player.step(2060., 880., 584., "");
    assert_eq!(mid.sample.len(), 1);
    assert_eq!(mid.sample[0].slot, marker);
    assert!(node(&player, "indicator").y > rest);
    player.step(4000., 880., 584., "");
    assert_eq!(node(&player, "indicator").y, node(&player, anchor).y);
    assert!(player.scene.measure(anchor, rect));
    empty(&player.step(4010., 880., 584., ""));
    player.scene.measure(anchor, None);
    player.step(4020., 880., 584., "");
    player.step(6000., 880., 584., "");
    assert_eq!(node(&player, "indicator").y, rest);
}

#[test]
fn host_mirror_survives_exit_reversal_remount_resize_and_presentation_change() {
    let mut player = Player::load(PROGRAM);
    let mut mirror = BTreeMap::<usize, Node>::new();
    let mut colors = None;
    let mut shell = None;
    for (time, width, cmd) in [
        (0, 880, ""),
        (1, 880, "click:commands"),
        (200, 880, "query:me"),
        (225, 880, "key:Escape"),
        (260, 880, "click:commands"),
        (500, 880, "key:Escape"),
        (800, 880, ""),
        (801, 880, "click:commands"),
        (850, 880, "system:reduce"),
        (900, 880, "key:Escape"),
        (930, 390, ""),
        (970, 390, "presentation:embedded"),
        (990, 390, "click:dark"),
        (999, 390, ""),
        (1010, 880, "presentation:custom"),
    ] {
        let p = player.step(time as f64, width as f64, 584., cmd);
        if p.reset {
            mirror.clear();
            colors = None;
            shell = None;
        }
        if let Some(table) = p.palette {
            colors = Some(table.colors);
        }
        if p.shell.is_some() {
            shell = p.shell;
        }
        for slot in p.remove {
            assert!(mirror.remove(&slot).is_some());
        }
        for part in p.put {
            mirror.insert(part.slot, part);
        }
        for pose in p.sample {
            let n = mirror.get_mut(&pose.slot).unwrap();
            (n.x, n.y, n.w, n.h) = (pose.x, pose.y, pose.w, pose.h);
            (n.opacity, n.scale, n.turn, n.fill) = (pose.opacity, pose.scale, pose.turn, pose.fill);
        }
        assert!(
            mirror.values().eq(player.scene.nodes()),
            "diverged at {cmd}"
        );
        assert_eq!(colors.as_ref().unwrap(), player.scene.palette());
        assert!(shell.as_ref() == player.shell());
    }
}

#[test]
fn keyframes_mix_with_base_values_and_reduction_stops_the_clock() {
    let mut scene = Scene::load(&json!({
        "version":3,
        "layouts":[{"minHeight":0,"shortBelow":0,"flags":[]}],
        "palettes":{"a":{"text":"#000000"}},
        "slots":[
            {"id":"pop", "rules":[{"all":[], "set":{"box":[0,0,50,50],"scale":2,
                "animation":{"property":"scale","ms":200,"repeat":"once","stops":[[0,1],[0.5,1.5],[1,1]]}}}]},
            {"id":"pulse", "rules":[{"all":[], "set":{"box":[0,0,50,50],"opacity":0.8,
                "animation":{"property":"opacity","ms":100,"repeat":"loop","stops":[[0,0],[1,1]]}}},
                {"all":["hide"],"set":{"hidden":true}}]}
        ]
    }).to_string());
    let mut step = |t, reduce, hide| {
        scene.advance(
            t,
            300.,
            500.,
            Facts {
                reduce,
                flags: if hide {
                    ["hide".to_owned()].into()
                } else {
                    Default::default()
                },
                ..facts()
            },
            false,
        )
    };
    assert!(step(0., false, false).more);
    let mid = step(50., false, false);
    assert_eq!(mid.sample[0].scale, 2.5);
    assert_eq!(mid.sample[1].opacity, 0.4);
    let reduced = step(65., true, false);
    assert!(!reduced.more);
    assert_eq!(reduced.sample[0].scale, 2.);
    assert_eq!(reduced.sample[1].opacity, 0.8);
    assert!(!step(80., false, true).more);
    let remount = step(123., false, false);
    assert!(remount.more);
    assert_eq!(remount.put[0].opacity, 0.);
    assert_eq!(step(273., false, false).sample[0].opacity, 0.4);
}

#[test]
fn palette_edits_repaint_idle_roles_and_retarget_an_active_fade() {
    let mut scene = Scene::load(
        &json!({
            "version":3,
            "layouts":[{"minHeight":0,"shortBelow":0,"flags":[]}],
            "palettes":{"a":{"brand":"#ff000000","hot":"#00ff00ff","text":"#000000"}},
            "slots":[{"id":"send", "rules":[
                {"all":[], "set":{"box":[0,0,50,50],"fill":"brand",
                    "motion":{"fill":{"ms":100,"bezier":[0,0,1,1]}}}},
                {"all":["hover"],"set":{"fill":"hot"}}
            ]}]
        })
        .to_string(),
    );
    let hover = || Facts {
        flags: ["hover".to_string()].into(),
        ..facts()
    };
    scene.advance(0., 300., 500., facts(), false);
    assert!(scene.update_palette("a", &[("hot", 0x0000ffff)]));
    let idle = scene.advance(5., 300., 500., facts(), false);
    empty(&idle);
    assert!(!idle.more && idle.palette.is_some());
    scene.advance(10., 300., 500., hover(), false);
    let mid = scene.advance(60., 300., 500., hover(), false);
    let color = mid.sample[0].fill.resolve(scene.palette());
    assert_eq!(color >> 8, 0x0000ff);
    assert!((127..=128).contains(&(color & 255)));
    assert!(scene.update_palette("a", &[("hot", 0x00ff00ff)]));
    let changed = scene.advance(60., 300., 500., hover(), false);
    assert_eq!(
        changed.sample[0].fill.resolve(scene.palette()) >> 8,
        0x00ff00
    );
    let end = scene.advance(110., 300., 500., hover(), false);
    assert!(!end.more);
    assert!(matches!(&end.sample[0].fill, tessera_slice::Paint::Role(name) if name=="hot"));
}

#[test]
fn hiding_a_slot_keeps_its_measurement_until_the_host_clears_it() {
    let mut player = Player::load(PROGRAM);
    player.step(0., 880., 584., "");
    let authored = node(&player, "card").w;
    assert!(player.scene.measure("card", Some([12., 22., 314., 45.])));
    player.step(1., 880., 584., "");
    assert_eq!(node(&player, "card").w, 314.);
    player.step(2., 880., 584., "click:keyboard");
    assert!(!player.scene.nodes().any(|n| n.id == "card"));
    player.step(3., 880., 584., "click:appearance");
    assert_eq!(node(&player, "card").w, 314.);
    assert!(player.scene.measure("card", None));
    player.step(4., 880., 584., "");
    assert_eq!(node(&player, "card").w, authored);
}
