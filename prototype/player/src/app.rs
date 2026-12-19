//! Demo application events. This is the only module that knows the product's commands.
use super::{Command, Facts};
use serde::Serialize;

#[derive(Serialize, Default, Clone, PartialEq)]
pub struct ShellState {
    pub page: String,
    pub reduce: bool,
    pub values: std::collections::BTreeMap<&'static str, bool>,
    pub locked: Vec<&'static str>,
    pub query: String,
    pub completion: String,
    pub current: usize,
    pub results: Vec<String>,
    pub accent: u32,
}

pub struct App {
    page: String,
    theme: String,
    dark: bool,
    reduce: bool,
    system_reduce: bool,
    hover: String,
    press: String,
    focus: String,
    pub open: bool,
    query: String,
    current: usize,
    draft: String,
    last: String,
    sending: Option<f64>,
}

impl Default for App {
    fn default() -> Self {
        Self {
            page: "appearance".into(),
            theme: "Iris".into(),
            dark: false,
            reduce: false,
            system_reduce: false,
            hover: String::new(),
            press: String::new(),
            focus: String::new(),
            open: false,
            query: String::new(),
            current: 0,
            draft: "I love these colors!".into(),
            last: String::new(),
            sending: None,
        }
    }
}

impl App {
    pub fn shell(&self, commands: &[Command], accent: u32, completion: &str) -> ShellState {
        ShellState {
            page: self.page.clone(),
            values: [
                ("dark", self.dark),
                ("reduce", self.reduce || self.system_reduce),
            ]
            .into(),
            locked: if self.system_reduce {
                vec!["reduce"]
            } else {
                vec![]
            },
            reduce: self.reduce || self.system_reduce,
            query: self.query.clone(),
            completion: completion.to_owned(),
            current: self.current,
            results: self
                .matches(commands)
                .iter()
                .map(|c| c.name.clone())
                .collect(),
            accent,
        }
    }
    fn matches<'a>(&self, commands: &'a [Command]) -> Vec<&'a Command> {
        let q = self.query.to_lowercase();
        commands
            .iter()
            .filter(|c| !self.system_reduce || c.action != "reduce")
            .filter(|c| c.name.to_lowercase().contains(&q))
            .collect()
    }
    fn choose(&mut self, id: &str, now: f64) {
        match id {
            "commands" => {
                self.open = !self.open;
                if self.open {
                    self.query.clear();
                    self.current = 0;
                }
                self.focus = if self.open { "query" } else { "" }.into();
            }
            "close" => self.open = false,
            "dark" => self.dark = !self.dark,
            "reduce" if !self.system_reduce => self.reduce = !self.reduce,
            "appearance" | "messages" | "keyboard" => self.page = id.into(),
            "send" if self.sending.is_none() && !self.draft.trim().is_empty() => {
                self.sending = Some(now + 950.)
            }
            _ => {
                if let Some(name) = id.strip_prefix("theme:") {
                    if matches!(name, "Iris" | "Tide" | "Ember") {
                        self.theme = name.into();
                    }
                }
            }
        }
        self.press.clear();
        if !self.open && self.focus == "query" {
            self.focus.clear();
        }
    }
    pub fn update(&mut self, commands: &[Command], event: &str, now: f64) -> Facts {
        if self.sending.is_some_and(|end| now >= end) {
            self.last = std::mem::take(&mut self.draft);
            self.sending = None;
        }
        let (kind, value) = event.split_once(':').unwrap_or((event, ""));
        let list = self.matches(commands);
        match (kind, value) {
            ("system", v) => self.system_reduce = v == "reduce",
            ("hover", id) => {
                self.hover = id.into();
                if let Some(i) = id
                    .strip_prefix("row:")
                    .or_else(|| id.strip_prefix("run:"))
                    .and_then(|i| i.parse().ok())
                    .filter(|i: &usize| *i < list.len())
                {
                    self.current = i;
                }
            }
            ("press", id) => self.press = id.into(),
            ("focus", id) => self.focus = id.into(),
            ("draft", v) if !self.open && self.sending.is_none() => self.draft = v.into(),
            ("query", v) if self.open => {
                self.query = v.into();
                self.current = 0;
            }
            ("key", "Escape") if self.open => self.choose("close", now),
            ("key", "ArrowDown") if self.open && !list.is_empty() => {
                self.current = (self.current + 1) % list.len()
            }
            ("key", "ArrowUp") if self.open && !list.is_empty() => {
                self.current = (self.current + list.len() - 1) % list.len()
            }
            ("key", "Tab") if self.open => {
                if let Some(c) = list.get(self.current) {
                    self.query = c.name.clone();
                    self.current = 0;
                }
            }
            ("key", "Enter") if !self.open && self.focus == "draft" => self.choose("send", now),
            ("click", "commands" | "close") => self.choose(value, now),
            ("click", id) if !self.open => self.choose(id, now),
            ("key", "Enter") | ("click", _) if self.open => {
                let idx = if kind == "key" {
                    Some(self.current)
                } else {
                    value.strip_prefix("row:").and_then(|x| x.parse().ok())
                };
                if let Some(c) = idx.and_then(|i| list.get(i)) {
                    self.open = false;
                    self.choose(&c.action, now);
                }
            }
            _ => {}
        }
        let mut f = Facts {
            palette: self.theme.clone() + if self.dark { ":dark" } else { "" },
            reduce: self.reduce || self.system_reduce,
            visible: self.open,
            ticking: self.sending.is_some(),
            ..Facts::default()
        };
        let list = self.matches(commands);
        self.current = self.current.min(list.len().saturating_sub(1));
        for (k, v) in [
            ("page", &self.page),
            ("theme", &self.theme),
            ("hover", &self.hover),
            ("press", &self.press),
            ("focus", &self.focus),
        ] {
            f.flags.insert(format!("{k}:{v}"));
        }
        for (key, set) in [
            ("dark", self.dark),
            ("reduce", f.reduce),
            ("systemReduce", self.system_reduce),
            ("empty", self.draft.trim().is_empty()),
            ("busy", f.ticking),
            ("sent", !self.last.is_empty() && self.draft.is_empty()),
        ] {
            if set {
                f.flags.insert(key.into());
            }
        }
        f.flags.insert(format!("count:{}", list.len()));
        f.flags.insert(format!("current:{}", self.current));
        for (i, c) in list.iter().enumerate() {
            f.flags.insert(format!("row:{i}"));
            f.text.insert(format!("row:{i}"), c.name.clone());
        }
        if let Some(c) = list.get(self.current) {
            if !self.query.is_empty()
                && c.name
                    .to_lowercase()
                    .starts_with(&self.query.to_lowercase())
            {
                if let Some(tail) = c.name.get(self.query.len()..) {
                    f.completion = self.query.clone() + tail;
                }
            }
        }
        f.text.insert(
            "title".into(),
            commands
                .iter()
                .find(|c| c.action == self.page)
                .unwrap()
                .name
                .clone(),
        );
        for (id, v) in [
            ("draft", &self.draft),
            ("last", &self.last),
            ("query", &self.query),
        ] {
            f.text.insert(id.into(), v.clone());
        }
        f
    }
}
