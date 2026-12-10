//! The user's own signifiers ("make your own", as the method says): a short symbol written in
//! front of a bullet and what it means, kept in order. Removing one tombstones it; bullets
//! that carry it keep the id, and since the key no longer lists it, it simply stops showing.

use rusqlite::params;

use crate::db::{Journal, new_id, now};
use crate::error::{Error, Result};
use crate::model::Signifier;
use crate::parse::RESERVED;

impl Journal {
    /// The user's signifiers, in their order.
    pub fn signifiers(&self) -> Result<Vec<Signifier>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, symbol, meaning FROM signifiers WHERE deleted_at IS NULL
             ORDER BY position, created_at",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Signifier {
                    id: r.get(0)?,
                    symbol: r.get(1)?,
                    meaning: r.get(2)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn add_signifier(&mut self, symbol: &str, meaning: &str) -> Result<Signifier> {
        let (symbol, meaning) = self.check_signifier(None, symbol, meaning)?;
        let id = new_id();
        let ts = now();
        self.conn.execute(
            "INSERT INTO signifiers (id, symbol, meaning, position, created_at, updated_at)
             VALUES (?1, ?2, ?3,
                     (SELECT COALESCE(MAX(position), -1) + 1 FROM signifiers
                      WHERE deleted_at IS NULL),
                     ?4, ?4)",
            params![id, symbol, meaning, ts],
        )?;
        Ok(Signifier {
            id,
            symbol,
            meaning,
        })
    }

    pub fn edit_signifier(&mut self, id: &str, symbol: &str, meaning: &str) -> Result<Signifier> {
        let (symbol, meaning) = self.check_signifier(Some(id), symbol, meaning)?;
        let n = self.conn.execute(
            "UPDATE signifiers SET symbol = ?2, meaning = ?3, updated_at = ?4
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, symbol, meaning, now()],
        )?;
        if n == 0 {
            return Err(Error::NotFound(id.to_string()));
        }
        Ok(Signifier {
            id: id.to_string(),
            symbol,
            meaning,
        })
    }

    pub fn remove_signifier(&mut self, id: &str) -> Result<()> {
        let ts = now();
        let n = self.conn.execute(
            "UPDATE signifiers SET deleted_at = ?2, updated_at = ?2
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, ts],
        )?;
        if n == 0 {
            return Err(Error::NotFound(id.to_string()));
        }
        Ok(())
    }

    /// A symbol is short, has no spaces (it is followed by one when typed), isn't one of the
    /// method's own marks, and isn't taken by another signifier.
    fn check_signifier(
        &self,
        id: Option<&str>,
        symbol: &str,
        meaning: &str,
    ) -> Result<(String, String)> {
        let symbol = symbol.trim();
        let meaning = meaning.trim();
        if symbol.is_empty() || meaning.is_empty() {
            return Err(Error::Invalid(
                "a signifier needs a symbol and a meaning".into(),
            ));
        }
        if symbol.chars().count() > 3 || symbol.chars().any(char::is_whitespace) {
            return Err(Error::Invalid(
                "a symbol is at most three characters, without spaces".into(),
            ));
        }
        if RESERVED.contains(&symbol) {
            return Err(Error::Invalid(format!(
                "{symbol} is already part of the key"
            )));
        }
        if self
            .signifiers()?
            .iter()
            .any(|s| s.symbol == symbol && Some(s.id.as_str()) != id)
        {
            return Err(Error::Invalid(format!("{symbol} is already a signifier")));
        }
        Ok((symbol.to_string(), meaning.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use crate::db::tests::{d, journal};
    use crate::model::{Kind, Place};

    #[test]
    fn custom_signifiers_mark_bullets_when_typed() {
        let mut j = journal();
        let money = j.add_signifier("$", "money").unwrap();
        let e = j
            .log(Place::day(d("2026-12-09")), "$ ? pay rent", None)
            .unwrap();
        assert_eq!(e[0].signs, vec![money.id.clone()]);
        assert!(e[0].explore);
        assert_eq!(e[0].text, "pay rent");
        assert_eq!(e[0].kind, Kind::Task);
    }

    #[test]
    fn symbols_are_checked() {
        let mut j = journal();
        j.add_signifier("$", "money").unwrap();
        for (symbol, meaning) in [
            ("$", "again"),
            ("*", "mine"),
            ("a b", "space"),
            ("", "x"),
            ("@", ""),
        ] {
            assert!(j.add_signifier(symbol, meaning).is_err(), "{symbol:?}");
        }
        assert!(j.add_signifier("@", "people").is_ok());
    }

    #[test]
    fn toggling_and_removing_a_signifier() {
        let mut j = journal();
        let at = j.add_signifier("@", "people").unwrap();
        let e = j
            .log(Place::day(d("2026-12-09")), "call Sam", None)
            .unwrap();
        let on = j.toggle_sign(&e[0].id, &at.id).unwrap();
        assert_eq!(on.signs, vec![at.id.clone()]);
        let off = j.toggle_sign(&e[0].id, &at.id).unwrap();
        assert!(off.signs.is_empty());

        j.toggle_sign(&e[0].id, &at.id).unwrap();
        j.remove_signifier(&at.id).unwrap();
        assert!(j.signifiers().unwrap().is_empty());
        // The bullet is untouched and still reads; the key just no longer lists the symbol.
        assert_eq!(j.get(&e[0].id).unwrap().text, "call Sam");
        // And a removed symbol is free to be defined again.
        assert!(j.add_signifier("@", "people").is_ok());
    }

    #[test]
    fn a_carried_bullet_keeps_its_signifiers() {
        let mut j = journal();
        let at = j.add_signifier("@", "people").unwrap();
        let e = j
            .log(Place::day(d("2026-12-08")), "@ ? call Sam", None)
            .unwrap();
        let copy = j
            .migrate(&e[0].id, Place::day(d("2026-12-09")), d("2026-12-09"))
            .unwrap();
        assert_eq!(copy.signs, vec![at.id]);
        assert!(copy.explore);
    }
}
