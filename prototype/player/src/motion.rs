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

#[derive(Default)]
pub struct Clock {
    tracks: HashMap<(usize, usize), Track>,
    pub now: f64,
    pub reduce: bool,
    pub active: bool,
}
impl Clock {
    pub fn forget(&mut self, i: usize) {
        self.tracks.retain(|(slot, _), _| *slot != i);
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
