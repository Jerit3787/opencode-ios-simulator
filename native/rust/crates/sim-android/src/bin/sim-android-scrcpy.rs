fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(sim_android::run(std::env::args().skip(1)))
}
