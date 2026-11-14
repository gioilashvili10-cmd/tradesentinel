# Project architecture rules

- Dashboard visuals must use semantic theme variables so saved Appearance settings always override the default palette.
- Apply database schema changes through the managed migration tool and retain its Drizzle migration files; this keeps deployed tables and generated client types aligned.