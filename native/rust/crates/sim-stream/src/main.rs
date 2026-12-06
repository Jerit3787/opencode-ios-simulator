fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(sim_stream::run(std::env::args().skip(1)))
}
