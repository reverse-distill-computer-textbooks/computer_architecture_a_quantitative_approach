# Quantitative exam-prep calculators

Start from [the published exam-prep index](https://reverse-distill-computer-textbooks.github.io/computer_architecture_a_quantitative_approach/#exam-prep). Solve each problem before revealing its answer. These independent models produce the same 13 worked answers in Python and Rust. Run from the repository root (Python 3.10+; Rust 1.85+):

```sh
python3 review/quantitative/model.py
cargo run --quiet --offline --locked --manifest-path review/quantitative/rust/Cargo.toml
python3 -m unittest discover -s review/quantitative -v
cargo test --offline --locked --manifest-path review/quantitative/rust/Cargo.toml
```

No dependencies beyond the standard libraries. The matching output is arithmetic, not a benchmark. The cache example is a serial latency model, the pipeline penalties do not overlap, the shard probabilities assume independent times, and the mesh formula is for the repository lab without contention. The software tests check all 65,536 possible byte-addition input pairs against widened arithmetic. The original SystemVerilog and VHDL examples still have their own test suite, `make test`.
