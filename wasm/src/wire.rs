//! The host supplies the lossless evidence tree without a claimed verdict.
//! Each child starts with a little-endian byte count. Objects alternate keys
//! and values. Scalar bytes hold the original UTF-8 text, including exponents.
use crate::{integer::Z, rational::Q};
use alloc::{borrow::ToOwned, string::String, vec::Vec};

#[derive(Clone, Copy, Default)]
pub struct Node<'a>(pub &'a [u8]);

impl<'a> Node<'a> {
    pub fn text(self) -> &'a str {
        core::str::from_utf8(self.0).unwrap()
    }
    pub fn integer(self) -> Z {
        Z::parse(self.text())
    }
    pub fn rational(self) -> Q {
        Q::parse(self.text())
    }
    pub fn index(self) -> usize {
        self.text().parse().unwrap()
    }

    pub fn items(self) -> impl Iterator<Item = Self> {
        let mut rest = self.0;
        core::iter::from_fn(move || {
            if rest.is_empty() {
                return None;
            }
            let size = u32::from_le_bytes(rest[..4].try_into().unwrap()) as usize;
            let (child, next) = rest[4..].split_at(size);
            rest = next;
            Some(Node(child))
        })
    }

    pub fn get(self, name: &str) -> Option<Self> {
        let mut it = self.items();
        while let Some(key) = it.next() {
            let value = it.next()?;
            if key.0 == name.as_bytes() {
                return Some(value);
            }
        }
        None
    }
    pub fn field(self, name: &str) -> Self {
        self.get(name).unwrap()
    }
    pub fn pair(self) -> [Self; 2] {
        let mut it = self.items();
        [it.next().unwrap(), it.next().unwrap()]
    }
    pub fn column(self) -> Vec<Q> {
        self.items().map(Self::rational).collect()
    }
}

pub const FAILED: &str = "check-failed";
pub const BOUND: &str = "bound-confirmed";
pub const EXCLUDED: &str = "excluded";
pub const UNRESOLVED: &str = "unresolved";
pub type Verdict = &'static str;

#[derive(Default)]
pub struct Values(Vec<(String, String)>);

fn quoted(out: &mut String, text: &str) {
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("\\t"),
            '\r' => out.push_str("\\r"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\0'..='\u{1f}' => {
                let hex = b"0123456789abcdef";
                out.push_str("\\u00");
                out.push(hex[c as usize / 16] as char);
                out.push(hex[c as usize % 16] as char);
            }
            _ => out.push(c),
        }
    }
    out.push('"');
}

impl Values {
    pub fn put(&mut self, key: &str, value: String) {
        if let Some((_, prev)) = self.0.iter_mut().find(|(k, _)| k == key) {
            *prev = value;
        } else {
            self.0.push((key.into(), value));
        }
    }
    pub fn tagged(&mut self, key: &str, tag: &str, value: String) {
        self.put(&(key.to_owned() + "@" + tag), value);
    }
    pub fn json(mut self, kind: &str, verdict: Verdict) -> Vec<u8> {
        // The canonical order uses UTF-16 code units, including user labels.
        for i in 1..self.0.len() {
            let mut j = i;
            while j > 0
                && self.0[j]
                    .0
                    .encode_utf16()
                    .cmp(self.0[j - 1].0.encode_utf16())
                    .is_lt()
            {
                self.0.swap(j - 1, j);
                j -= 1;
            }
        }
        let mut s = String::from("{\"kind\":");
        quoted(&mut s, kind);
        s.push_str(",\"values\":{");
        for (i, (key, value)) in self.0.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            quoted(&mut s, key);
            s.push(':');
            quoted(&mut s, value);
        }
        s.push_str("},\"verdict\":");
        quoted(&mut s, verdict);
        s.push('}');
        s.into_bytes()
    }
}
