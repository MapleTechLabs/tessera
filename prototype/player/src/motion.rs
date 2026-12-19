use crate::Paint;
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Clone, Deserialize)]
#[serde(untagged)]
pub enum Curve {
    Time { ms: f64, bezier: [f64; 4] },
    Spring { k: f64, c: f64 },
}

fn cubic(a: f64, b: f64, t: f64) -> f64 {
    3. * t * (1. - t) * (a * (1. - t) + b * t) + t * t * t
}

struct Track {
    at: f64,
    from: f64,
    to: f64,
    velocity: f64,
    curve: Option<Curve>,
}

impl Track {
    fn sample(&self, now: f64) -> (f64, f64, bool) {
        let age = (now - self.at).max(0.);
        match self.curve {
            Some(Curve::Time {
                ms,
                bezier: [a, b, c, d],
            }) if age < ms => {
                if age == 0. {
                    return (self.from, 0., true);
                }
                let (mut l, mut r) = (0., 1.);
                for _ in 0..22 {
                    let t = (l + r) / 2.;
                    if cubic(a, c, t) < age / ms {
                        l = t;
                    } else {
                        r = t;
                    }
                }
                (
                    self.from + (self.to - self.from) * cubic(b, d, (l + r) / 2.),
                    0.,
                    true,
                )
            }
            Some(Curve::Spring { k, c }) if age < 2000. => {
                let t = age / 1000.;
                let a = self.from - self.to;
                let b = self.velocity + c * a / 2.;
                let q = k - c * c / 4.;
                let w = q.abs().sqrt();
                let (cs, sn) = if q.abs() < 1e-8 {
                    (1., t)
                } else if q > 0. {
                    ((w * t).cos(), (w * t).sin() / w)
                } else {
                    ((w * t).cosh(), (w * t).sinh() / w)
                };
                let decay = (-c * t / 2.).exp();
                let x = decay * (a * cs + b * sn);
                let v = decay * (b * cs - q * a * sn) - c * x / 2.;
                if x.abs() < 0.0001 && v.abs() < 0.001 {
                    (self.to, 0., false)
                } else {
                    (self.to + x, v, true)
                }
            }
            _ => (self.to, 0., false),
        }
    }
}

struct Blend {
    from: Paint,
    to: Paint,
    progress: Track,
}
impl Blend {
    fn sample(&self, now: f64, palette: &HashMap<String, u32>) -> (Paint, bool) {
        let (p, _, active) = self.progress.sample(now);
        if !active {
            return (self.to.clone(), false);
        }
        let a = self.from.resolve(palette);
        let b = self.to.resolve(palette);
        // Mix in premultiplied sRGB. Invisible endpoint colors must not bleed
        // into a fade. Hosts still receive straight, packed RGBA8.
        let p = p.clamp(0., 1.);
        let left = (a & 255) as f64 * (1. - p);
        let right = (b & 255) as f64 * p;
        let alpha = left + right;
        let mut value = alpha.round() as u32;
        if value > 0 {
            for shift in [8, 16, 24] {
                let x = ((a >> shift) & 255u32) as f64;
                let y = ((b >> shift) & 255u32) as f64;
                value |= (((x * left + y * right) / alpha).round() as u32) << shift;
            }
        }
        (Paint::Rgba(value), true)
    }
}

#[derive(Clone, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Property {
    Turn,
    Scale,
    Opacity,
}

#[derive(Clone, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Repeat {
    Once,
    Loop,
}

#[derive(Clone, Deserialize, PartialEq)]
pub struct Keyframes {
    pub property: Property,
    ms: f64,
    repeat: Repeat,
    stops: Vec<(f64, f64)>,
}

impl Keyframes {
    fn identity(&self) -> f64 {
        match self.property {
            Property::Turn => 0.,
            Property::Scale | Property::Opacity => 1.,
        }
    }

    fn sample(&self, elapsed: f64) -> (f64, bool) {
        let phase = elapsed / self.ms;
        let t = match self.repeat {
            Repeat::Loop => phase.fract(),
            Repeat::Once if phase >= 1. => return (self.identity(), false),
            Repeat::Once => phase,
        };
        // Offsets span [0,1] and are strictly increasing in linked programs.
        let i = self.stops.partition_point(|(at, _)| *at <= t);
        let (a, x) = self.stops[i - 1];
        let (b, y) = self.stops[i];
        (x + (y - x) * (t - a) / (b - a), true)
    }
}

#[derive(Default)]
pub struct Clock {
    timelines: HashMap<usize, (Keyframes, f64)>,
    tracks: HashMap<(usize, usize), Track>,
    fills: HashMap<usize, Blend>,
    pub now: f64,
    pub reduce: bool,
    pub active: bool,
}
impl Clock {
    pub fn forget(&mut self, i: usize) {
        self.fills.remove(&i);
        self.timelines.remove(&i);
        for channel in 0..=10 {
            self.tracks.remove(&(i, channel));
        }
    }
    /// A binding owns its start time. Re-evaluating an unchanged rule preserves phase.
    pub fn animation(&mut self, i: usize, keys: Option<&Keyframes>) -> Option<f64> {
        let Some(keys) = keys else {
            self.timelines.remove(&i);
            return None;
        };
        let (last, start) = self
            .timelines
            .entry(i)
            .or_insert_with(|| (keys.clone(), self.now));
        if last != keys {
            last.clone_from(keys);
            *start = self.now;
        }
        if self.reduce {
            // Decorative loops rest. A one-shot completes without replay on restore.
            if keys.repeat == Repeat::Once {
                *start = self.now - keys.ms;
                return None;
            }
            return None;
        }
        let (value, active) = keys.sample(self.now - *start);
        self.active |= active;
        Some(value)
    }

    // Only a role change starts a fill transition. Table revisions do not
    // manufacture N color animations. A running blend reads the latest table.
    pub fn fill(
        &mut self,
        i: usize,
        target: Paint,
        curve: Option<&Curve>,
        palette: &HashMap<String, u32>,
    ) -> Paint {
        let Some(curve) = curve else {
            self.fills.remove(&i);
            return target;
        };
        let blend = self.fills.entry(i).or_insert_with(|| Blend {
            from: target.clone(),
            to: target.clone(),
            progress: Track {
                at: self.now,
                from: 1.,
                to: 1.,
                velocity: 0.,
                curve: None,
            },
        });
        if self.reduce {
            blend.to = target.clone();
            blend.progress.curve = None;
            return target;
        }
        if blend.to != target {
            blend.from = blend.sample(self.now, palette).0;
            blend.to = target;
            blend.progress = Track {
                at: self.now,
                from: 0.,
                to: 1.,
                velocity: 0.,
                curve: Some(curve.clone()),
            };
        }
        let (value, active) = blend.sample(self.now, palette);
        self.active |= active;
        value
    }
    // A cold binding starts at rest. Presence explicitly seeds its entry position.
    pub fn value(&mut self, i: usize, channel: usize, to: f64, curve: Option<&Curve>) -> f64 {
        let track = self.tracks.entry((i, channel)).or_insert(Track {
            at: self.now,
            from: to,
            to,
            velocity: 0.,
            curve: None,
        });
        if self.reduce || curve.is_none() {
            track.to = to;
            track.curve = None;
            return to;
        }
        if track.to != to {
            let (from, velocity, _) = track.sample(self.now);
            *track = Track {
                at: self.now,
                from,
                to,
                velocity,
                curve: curve.cloned(),
            };
        }
        let (x, _, active) = track.sample(self.now);
        self.active |= active;
        x
    }
}
