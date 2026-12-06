use std::process::ExitCode;

fn main() -> ExitCode {
    sim_accessibility::cli::run(std::env::args().skip(1))
}
