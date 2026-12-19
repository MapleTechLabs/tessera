use tessera_slice::{Node, Paint, Patch, Player, ShellState};

// Only scenario assertions need a materialized snapshot. All real hosts consume patches.
struct Frame {
    nodes: Vec<Node>,
    shell: Option<ShellState>,
    patch: Patch,
}
impl std::ops::Deref for Frame {
    type Target = Patch;
    fn deref(&self) -> &Patch {
        &self.patch
    }
}
trait Snapshot {
    fn frame(&mut self, now: f64, w: f64, h: f64, event: &str) -> Frame;
}
impl Snapshot for Player {
    fn frame(&mut self, now: f64, w: f64, h: f64, event: &str) -> Frame {
        let patch = self.step(now, w, h, event);
        let nodes = self
            .scene
            .nodes()
            .cloned()
            .map(|mut n| {
                n.fill = Paint::Rgba(n.fill.resolve(self.scene.palette()));
                n
            })
            .collect();
        Frame {
            nodes,
            shell: self.shell().cloned(),
            patch,
        }
    }
}

const PROGRAM: &str = include_str!("../../out/program.json");

fn node<'a>(f: &'a Frame, id: &str) -> &'a Node {
    f.nodes
        .iter()
        .find(|n| n.id == id)
        .unwrap_or_else(|| panic!("missing {id}"))
}
fn frame(p: &mut Player, t: f64, event: &str) -> Frame {
    p.frame(t, 1000., 700., event)
}

#[test]
fn responsive_and_glide() {
    let mut p = Player::load(PROGRAM);
    let initial = frame(&mut p, 0., "");
    assert!(!initial.more);
    let y = node(&initial, "indicator").y;
    assert_eq!(node(&initial, "nav").w, 204.);
    let start = frame(&mut p, 1., "click:keyboard");
    assert_eq!(node(&start, "indicator").y, y);
    let mid = frame(&mut p, 81., "");
    assert!((y..y + 84.).contains(&node(&mid, "indicator").y));
    let end = frame(&mut p, 231., "");
    assert_eq!(node(&end, "indicator").y, y + 84.);
    assert_eq!(node(&end, "indicator").y, node(&end, "keyboard").y);
    for (w, expected) in [(701., 204.), (700., 68.), (640., 68.)] {
        let f = p.frame(300., w, 480., "click:appearance");
        assert_eq!(node(&f, "nav").w, expected);
        assert!(node(&f, "card").y + node(&f, "card").h <= 480.);
        assert_eq!(node(&f, "appearance").text.is_empty(), w <= 700.);
        assert_eq!(node(&f, "appearance").label, "Appearance");
    }
}
#[test]
fn move_destination_without_changing_motion_code() {
    let mut program: serde_json::Value = serde_json::from_str(PROGRAM).unwrap();
    let anchor = program["slots"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|slot| slot["id"] == "anchor:keyboard")
        .unwrap();
    anchor["rules"][0]["set"]["box"][1] = 188.into();
    let mut p = Player::load(&program.to_string());
    frame(&mut p, 0., "");
    frame(&mut p, 10., "click:keyboard");
    assert_eq!(node(&frame(&mut p, 240., ""), "indicator").y, 188.);
}
#[test]
fn interrupted_spring_continues_from_presented_position_and_velocity() {
    let mut p = Player::load(PROGRAM);
    frame(&mut p, 0., "");
    frame(&mut p, 1., "hover:messages");
    let m = frame(&mut p, 50., "");
    let value = node(&m, "tile:messages").turn;
    assert!(value < 0. && value > -4.);
    assert_eq!(node(&m, "tile:keyboard").turn, 0.);
    assert_eq!(
        node(&frame(&mut p, 50., "hover:"), "tile:messages").turn,
        value
    );
    assert!(node(&frame(&mut p, 51., ""), "tile:messages").turn < value);
    let settled = frame(&mut p, 2051., "");
    assert_eq!(node(&settled, "tile:messages").turn, 0.);
    assert!(!settled.more);
}
#[test]
fn keyboard_completion_and_placement() {
    let mut p = Player::load(PROGRAM);
    frame(&mut p, 0., "click:commands");
    frame(&mut p, 50., "query:me");
    let visible = frame(&mut p, 180., "");
    let n = node(&visible, "sheet");
    assert_eq!((n.x, n.y, n.w, n.opacity), (180., 126., 640., 1.));
    assert_eq!(node(&visible, "query").completion, "messages");
    let small = p.frame(200., 640., 480., "key:Tab");
    let n = node(&small, "sheet");
    assert!((n.y - 86.4).abs() < 0.001);
    assert_eq!((n.x, n.w), (24., 592.));
    assert_eq!(node(&small, "query").text, "Messages");
    let result = frame(&mut p, 210., "key:Enter");
    assert!(!result.modal);
    assert!(node(&result, "query").disabled);
    assert_eq!(node(&result, "heading").text, "Messages");
}
#[test]
fn reversal_releases_exactly_once_and_ignores_spinner() {
    let mut p = Player::load(PROGRAM);
    frame(&mut p, 0., "click:send");
    frame(&mut p, 1., "click:commands");
    let a = frame(&mut p, 81., "click:close");
    assert_eq!(a.hold, Some(1));
    let b = frame(&mut p, 109., "");
    let c = frame(&mut p, 109., "click:commands");
    assert_eq!(node(&b, "sheet").opacity, node(&c, "sheet").opacity);
    assert_eq!((c.hold, c.cancels), (None, 1));
    let d = frame(&mut p, 150., "key:Escape");
    assert_eq!(d.hold, Some(2));
    assert_eq!(frame(&mut p, 201., "").hold, Some(2));
    let end = frame(&mut p, 270., "");
    assert_eq!((end.hold, end.cancels, end.releases), (None, 1, 1));
    assert!(end.more && node(&end, "spinner").turn > 0.);
    assert!(!end.nodes.iter().any(|n| n.id == "overlay"));
    assert_eq!(frame(&mut p, 1050., "").releases, 1);
}
#[test]
fn reduction_snaps_every_track_including_a_live_hold() {
    let mut p = Player::load(PROGRAM);
    frame(&mut p, 0., "");
    frame(&mut p, 10., "click:dark");
    frame(&mut p, 20., "click:commands");
    frame(&mut p, 80., "click:close");
    let f = frame(&mut p, 100., "system:reduce");
    assert_eq!(f.releases, 1);
    assert!(!f.more);
    assert_eq!(node(&f, "dark:knob").x - node(&f, "dark:track").x, 19.);
    assert_eq!(node(&f, "tile:appearance").turn, 0.);
    let m = frame(&mut p, 110., "click:commands");
    assert!(m.modal && !m.more);
    assert_eq!(node(&m, "sheet").opacity, 1.);
    assert_eq!(frame(&mut p, 111., "key:Escape").releases, 2);
}
#[test]
fn press_snaps_release_eases_and_theme_reaches_the_card() {
    let mut p = Player::load(PROGRAM);
    let light = frame(&mut p, 0., "");
    let pressed = frame(&mut p, 1., "press:send");
    assert_eq!(node(&pressed, "send").scale, 0.96);
    frame(&mut p, 20., "press:");
    assert!((0.96..1.).contains(&node(&frame(&mut p, 36., ""), "send").scale));
    assert_eq!(node(&frame(&mut p, 170., ""), "send").scale, 1.);
    frame(&mut p, 180., "click:theme:Ember");
    frame(&mut p, 190., "click:dark");
    let new = frame(&mut p, 340., "");
    assert_ne!(node(&light, "card").fill, node(&new, "card").fill);
    assert_eq!(node(&new, "send").fill, Paint::Rgba(0xed7358ff));
    assert!(node(&frame(&mut p, 341., "draft: "), "send").disabled);
    assert!(!frame(&mut p, 350., "click:send")
        .nodes
        .iter()
        .any(|n| n.id == "spinner"));
}

#[test]
fn phone_layout_fits_and_reuses_the_tab_indicator() {
    for (width, height) in [
        (320., 550.),
        (375., 647.),
        (390., 719.),
        (390., 720.),
        (390., 763.),
        (430., 839.),
        (520., 800.),
    ] {
        let mut p = Player::load(PROGRAM);
        let f = p.frame(0., width, height, "");
        let bar = node(&f, "tabBar");
        let first = node(&f, "appearance");
        let third = node(&f, "keyboard");
        let bottom = |id: &str| node(&f, id).y + node(&f, id).h;
        assert!(bottom("card") <= bar.y && bottom("tabBar") <= height);
        assert!(bottom("options") <= node(&f, "preview").y);
        assert!(first.x < third.x && first.y == third.y);
        assert!(node(&f, "dark").h >= 44.);
        assert!(node(&f, "send").h >= 44.);
        assert!(node(&f, "commands").w >= 44.);
        assert!(node(&f, "art:Iris").decorative);
        assert_eq!(node(&f, "theme:Iris").selected, Some(true));
        assert_eq!(node(&f, "indicator").x, first.x);
        p.frame(10., width, height, "click:keyboard");
        let mid = p.frame(60., width, height, "");
        let marker = node(&mid, "indicator");
        assert!(first.x < marker.x && marker.x < third.x);
        assert_eq!(marker.y, first.y);
        let end = p.frame(240., width, height, "");
        assert_eq!(node(&end, "indicator").x, third.x);
        let resized = p.frame(241., 844., 468., "");
        assert_eq!(node(&resized, "indicator").x, node(&resized, "keyboard").x);
        assert_eq!(node(&resized, "indicator").y, node(&resized, "keyboard").y);
    }
}

#[test]
fn phone_commands_and_touch_reduction() {
    let mut p = Player::load(PROGRAM);
    let at = |p: &mut Player, t, event| p.frame(t, 390., 763., event);
    at(&mut p, 0., "click:dark");
    let dark = at(&mut p, 100., "click:reduce");
    assert!(dark.dark && !dark.more);
    let commands = at(&mut p, 120., "click:commands");
    assert_eq!(node(&commands, "sheet").y, 14.);
    assert_eq!(node(&commands, "escape").text, "Cancel");
    assert!(node(&commands, "escape").h >= 44.);
    assert!(node(&commands, "row:4").y + 44. < 360.);
    assert!(!commands.nodes.iter().any(|n| n.id.starts_with("run:")));
    assert!(node(&commands, "draft").decorative && node(&commands, "draft").disabled);
    let filtered = at(&mut p, 121., "query:mes");
    assert_eq!(node(&filtered, "query").completion, "messages");
    let chosen = at(&mut p, 122., "click:row:0");
    assert!(chosen.dark && !chosen.more && !chosen.modal);
    assert_eq!(node(&chosen, "heading").text, "Messages");
    assert_eq!(node(&chosen, "indicator").x, node(&chosen, "messages").x);
    assert_eq!(chosen.releases, 1);
}

#[test]
fn native_containers_bind_only_their_local_content() {
    let mut p = Player::load(PROGRAM);
    let at = |p: &mut Player, t, event| p.frame(t, 358., 0., event);
    let a = at(&mut p, 0., "presentation:embedded");
    assert!(a
        .nodes
        .iter()
        .all(|n| matches!(n.region.as_str(), "themes" | "composer")));
    assert_eq!(node(&a, "art:Tide").region, "themes");
    assert_eq!(node(&a, "card").w, 358.);
    assert_eq!(node(&a, "card").y, 0.);
    assert_eq!(node(&a, "theme:Iris").y, 0.);
    at(&mut p, 1., "click:commands");
    let search = at(&mut p, 100., "query:mes");
    assert!(search.modal && !search.more && search.hold.is_none());
    let shell = search.shell.unwrap();
    assert_eq!(shell.results, ["Messages"]);
    assert_eq!(shell.completion, "messages");
    let messages = at(&mut p, 110., "key:Enter");
    assert!(!messages.modal && messages.hold.is_none() && messages.releases == 0);
    assert_eq!(node(&messages, "received").region, "thread");
    assert_eq!(messages.shell.unwrap().page, "messages");
}

#[test]
fn changing_presentations_preserves_application_state_and_pending_work() {
    let mut p = Player::load(PROGRAM);
    frame(&mut p, 0., "presentation:embedded");
    frame(&mut p, 10., "click:theme:Tide");
    frame(&mut p, 20., "click:dark");
    frame(&mut p, 30., "click:messages");
    frame(&mut p, 40., "draft:Still here");
    let custom = frame(&mut p, 50., "presentation:custom");
    assert!(custom.dark && custom.shell.is_none());
    assert_eq!(node(&custom, "draft").text, "Still here");
    assert_eq!(node(&custom, "messages").selected, Some(true));
    frame(&mut p, 70., "click:send");
    let pending = frame(&mut p, 100., "presentation:embedded");
    assert_eq!(node(&pending, "spinner").region, "composer");
    assert_eq!(pending.shell.unwrap().accent, 0x269fa5ff);
    let sent = frame(&mut p, 1100., "");
    assert_eq!(node(&sent, "sent").text, "Still here");
}

#[test]
fn resizing_snaps_a_glide_even_when_the_destination_did_not_move() {
    let mut p = Player::load(PROGRAM);
    p.frame(0., 880., 584., "");
    p.frame(1., 880., 584., "click:keyboard");
    let resized = p.frame(48., 881., 584., "");
    assert_eq!(node(&resized, "indicator").y, node(&resized, "keyboard").y);
}

#[test]
fn system_reduce_motion_never_changes_the_app_preference() {
    let mut p = Player::load(PROGRAM);
    let locked = frame(&mut p, 0., "system:reduce");
    assert!(node(&locked, "reduce").disabled);
    frame(&mut p, 1., "click:reduce");
    frame(&mut p, 2., "presentation:embedded");
    frame(&mut p, 3., "click:commands");
    let filtered = frame(&mut p, 4., "query:reduce");
    assert!(filtered.shell.unwrap().results.is_empty());
    frame(&mut p, 5., "key:Enter");
    let unlocked = frame(&mut p, 6., "system:full");
    let shell = unlocked.shell.unwrap();
    assert!(!shell.reduce);
    assert_eq!(shell.results, ["Reduce motion"]);
}
