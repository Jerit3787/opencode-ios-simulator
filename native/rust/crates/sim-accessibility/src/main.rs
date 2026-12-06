use std::process::ExitCode;

fn main() -> ExitCode {
    ExitCode::from(sim_accessibility::cli::run(std::env::args().skip(1)))
}
