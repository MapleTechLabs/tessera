use base64::{Engine, engine::general_purpose::STANDARD};
use rune::{
    AppSpec, Color, Cx, El, Image, ImageCache, Key, KeyEvent, Phase, TextEdit, TextStyle, Tx, col,
    row, text, text_input,
};
use std::{collections::HashMap, sync::Arc, time::Duration};
use tessera_slice::{Patch, Player};

const SIZE: (f32, f32) = (880., 584.);
struct Host {
    player: Player,
    frame: Patch,
    size: (f32, f32),
    assets: HashMap<String, Image>,
    fields: HashMap<String, TextEdit>,
    hover: String,
    focus: String,
    replay: Vec<String>,
}
impl Host {
    fn new() -> Self {
        let program = std::fs::read_to_string("out/program.json").unwrap();
        let data = std::fs::read_to_string("out/assets.json").unwrap();
        let cache = ImageCache::new(Arc::new(|| {}));
        let assets = serde_json::from_str::<HashMap<String, String>>(&data)
            .unwrap()
            .into_iter()
            .map(|(key, value)| {
                let img = cache.load(STANDARD.decode(value).unwrap());
                (key, img)
            })
            .collect::<HashMap<_, _>>();
        // Queue the complete pack before waiting for a deterministic first frame.
        for image in assets.values() {
            image.wait().unwrap();
        }
        let mut host = Self {
            player: Player::load(&program),
            frame: Patch::default(),
            size: SIZE,
            assets,
            fields: HashMap::new(),
            hover: String::new(),
            focus: String::new(),
            replay: vec![],
        };
        host.step("", 0.);
        host
    }
    fn step(&mut self, event: &str, time: f64) {
        self.frame = self
            .player
            .step(time * 1000., self.size.0 as f64, self.size.1 as f64, event);
        for n in &self.frame.put {
            if n.input.is_empty() {
                continue;
            }
            let edit = self
                .fields
                .entry(n.input.clone())
                .or_insert_with(|| TextEdit::new(&n.text));
            if edit.text != n.text {
                *edit = TextEdit::new(&n.text);
            }
        }
    }
    fn dispatch(&mut self, event: &str, tx: &mut Tx) {
        let open = self.frame.modal;
        self.step(event, tx.clock());
        tx.instant();
        if self.frame.modal && !open {
            tx.focus_when_shown("query", false);
        }
        if self.frame.more {
            tx.wake_after(Duration::ZERO);
        }
    }
    fn poll(&mut self, now: f64, tx: &mut Tx) -> bool {
        if !self.replay.is_empty() {
            let frame = (now * 30.).round() as usize;
            if let Some(cmd) = self.replay.get(frame).cloned() {
                self.step(&cmd, now);
                tx.instant();
                return true;
            }
        }
        let focused = tx.focused().unwrap_or("").to_string();
        if self.focus != focused {
            self.focus = focused;
            self.dispatch(&format!("focus:{}", self.focus), tx);
        } else if self.frame.more {
            self.step("", now);
            tx.instant();
            if self.frame.more {
                tx.wake_after(Duration::ZERO)
            }
        } else {
            return false;
        }
        true
    }
    fn key(&mut self, event: &KeyEvent, tx: &mut Tx) -> bool {
        let cmd = match &event.key {
            Key::Text(s) if (event.mods.cmd || event.mods.ctrl) && s.eq_ignore_ascii_case("k") => {
                "click:commands"
            }
            Key::Escape if self.frame.modal => "key:Escape",
            Key::Up if self.frame.modal => "key:ArrowUp",
            Key::Down if self.frame.modal => "key:ArrowDown",
            Key::Tab if self.frame.modal => "key:Tab",
            Key::Enter if self.frame.modal => "key:Enter",
            _ => return false,
        };
        self.dispatch(cmd, tx);
        true
    }
}

fn color(v: u32) -> Color {
    let c = |shift: u32| ((v >> shift) & 255) as f32 / 255.;
    Color {
        r: rune::color::srgb_decode(c(24)),
        g: rune::color::srgb_decode(c(16)),
        b: rune::color::srgb_decode(c(8)),
        a: c(0),
    }
}

fn view(s: &Host, cx: &mut Cx<Host>) -> El {
    let reduce = cx.system_reduced_motion();
    let mut surface =
        col()
            .key("root")
            .w_full()
            .h_full()
            .on_layout_tx(move |s: &mut Host, [_, _, w, h], tx| {
                s.size = (w, h);
                s.dispatch(
                    if reduce {
                        "system:reduce"
                    } else {
                        "system:full"
                    },
                    tx,
                );
            });
    let palette = s.player.scene.palette();
    for n in s.player.scene.nodes() {
        let w = n.w as f32;
        let h = n.h as f32;
        let ink = color(n.ink.resolve(palette));
        let font = TextStyle::new(n.size as f32, if n.bold { 650. } else { 400. });
        let mut part = row()
            .key(n.id.clone())
            .size(w, h)
            .absolute(n.x as f32, n.y as f32)
            .fill(color(n.fill.resolve(palette)))
            .radius(n.radius as f32)
            .opacity(n.opacity as f32)
            .scale(n.scale as f32)
            .rotate((n.turn as f32).to_radians())
            .center_y();
        let stroke = n.stroke.resolve(palette);
        if stroke != 0 {
            part = part.border(1., color(stroke));
        }
        if n.centered {
            part = part.center();
        }
        if let Some(img) = s.assets.get(&n.image) {
            part = part.pixels_fit(img.pixels(), rune::SurfaceFit::Fill);
        } else if !n.input.is_empty() && !n.disabled {
            let field = n.input.clone();
            let edit_id = field.clone();
            part = part.key(format!("field:{}", n.id));
            if !n.completion.is_empty() {
                part = part.child(
                    text(&n.completion)
                        .font(font)
                        .color(ink.alpha(0.32))
                        .inert(),
                );
            }
            part = part.child(
                text_input(&s.fields[&field], font.lh(n.size as f32 * 1.3))
                    .key(n.id.clone())
                    .size(w, n.size as f32 * 1.3)
                    .absolute(0., (h - n.size as f32 * 1.3) / 2.)
                    .single_line()
                    .color(ink)
                    .label(&n.label)
                    .placeholder(&n.label, ink.alpha(0.5))
                    .on_edit(move |s: &mut Host| s.fields.get_mut(&edit_id).unwrap())
                    .on_input_change(move |s: &mut Host, tx| {
                        let edit = format!("{}:{}", field, s.fields[&field].text);
                        s.dispatch(&edit, tx);
                    })
                    .on_input_key(Host::key)
                    .on_submit(|s: &mut Host, tx| s.dispatch("key:Enter", tx)),
            );
        } else if !n.text.is_empty() {
            if !n.completion.is_empty() {
                let lh = n.size as f32 * 1.3;
                part = part.child(
                    text(&n.completion)
                        .font(font.lh(lh))
                        .color(ink.alpha(0.32))
                        .absolute(0., (h - lh) / 2.)
                        .inert(),
                );
            }
            part = part
                .pl(n.inset as f32)
                .child(text(&n.text).font(font).color(ink).single_line().inert());
        }
        if !n.action.is_empty() && !n.disabled {
            let id = n.id.clone();
            let press = format!("press:{id}");
            let action = format!("click:{}", n.action);
            part = part
                .role("button")
                .label(&n.label)
                .focusable(true)
                .on_hover_change(move |s: &mut Host, hover, tx| {
                    if hover || s.hover == id {
                        s.hover = if hover { id.clone() } else { String::new() };
                        s.dispatch(&format!("hover:{}", s.hover), tx);
                    }
                })
                .on_drag(move |s: &mut Host, d, tx| match d.phase {
                    Phase::Down => s.dispatch(&press, tx),
                    Phase::Up => s.dispatch("press:", tx),
                    _ => tx.live_only(),
                })
                .on_press_tx(move |s: &mut Host, tx| s.dispatch(&action, tx));
        } else if n.input.is_empty() || n.disabled {
            part = part.inert();
        }
        surface = surface.child(part);
    }
    surface
}
fn main() {
    rune::run(AppSpec {
        scenes: &[("replay", |s: &mut Host| {
            let json = std::fs::read_to_string("out/events.json").unwrap();
            s.replay = serde_json::from_str(&json).unwrap();
        })],
        min_size: Some((420., 468.)),
        poll: Some(Host::poll),
        on_key: Some(Host::key),
        ..AppSpec::new("Tessera · Rune", SIZE, Host::new, view)
    })
}
