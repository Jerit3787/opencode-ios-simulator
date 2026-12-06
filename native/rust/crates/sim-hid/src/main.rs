fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(sim_hid::run(std::env::args().skip(1)))
}
