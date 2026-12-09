use thiserror::Error;

#[derive(Debug, Error)]
pub enum Error {
    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("no entry with id {0}")]
    NotFound(String),

    /// The request is well-formed but not allowed by the journal's rules, e.g. completing a
    /// note or indenting the first bullet of a day.
    #[error("{0}")]
    Invalid(String),
}

pub type Result<T> = std::result::Result<T, Error>;
