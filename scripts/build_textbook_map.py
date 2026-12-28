# /// script
# requires-python = ">=3.11"
# dependencies = ["pypdf", "cryptography"]
# ///
"""Write data/textbooks.json: the textbook page for every guide in the reader.

Run: uv run scripts/build_textbook_map.py   (needs the local textbooks/ folder)
Editions 1-6 have page numbers in data/textbook-pages.json. The 7th edition is mapped by
section number through its PDF bookmarks.
"""
import json
import re
from pathlib import Path

from pypdf import PdfReader

import textbook_map as tm

ROOT = Path(__file__).resolve().parents[1]
SEVENTH = "Hennessy J. L., Patterson D. A., Kozyrakis C. - Computer Architecture, 7th Edition - 2027.pdf"

GROUPS = {  # chapter guide: chapter or appendix
    "ch01_fundamentals": "1", "ch02_memory_hierarchy": "2", "ch03_ilp": "3", "ch04_dlp": "4",
    "ch05_tlp": "5", "ch06_wsc": "6", "ch07_dsa": "7", "appA_isa": "A", "appC_pipelining": "C",
    "appD_storage": "D", "appE_embedded": "E", "appF_interconnect": "F", "appH_vliw": "H",
    "appJ_arithmetic": "J",
}
SEVENTH_SECTIONS = {  # guide folder: section in the 7th edition
    "ch01_fundamentals/amdahl_speedup": "1.10", "ch01_fundamentals/cpi_power_counters": "1.5",
    "ch01_fundamentals/python": "1.6",
    "ch02_memory_hierarchy/set_assoc_cache": "B.1", "ch02_memory_hierarchy/cache_3c_policies": "B.3",
    "ch02_memory_hierarchy/victim_cache": "2.3", "ch02_memory_hierarchy/way_predict_vipt": "2.3",
    "ch02_memory_hierarchy/stream_buffer": "2.3", "ch02_memory_hierarchy/stride_prefetcher": "2.3",
    "ch02_memory_hierarchy/nonblocking_cache": "2.3", "ch02_memory_hierarchy/nb_set_assoc_cache": "2.3",
    "ch02_memory_hierarchy/writeback_nbcache": "2.3", "ch02_memory_hierarchy/alloy_dram_cache": "2.3",
    "ch02_memory_hierarchy/dram_controller": "2.2", "ch02_memory_hierarchy/tlb_walker": "B.4",
    "ch02_memory_hierarchy/nested_pt_walker": "2.4", "ch02_memory_hierarchy/prime_probe_qos": "3.12",
    "ch03_ilp/branch_predictor": "3.4", "ch03_ilp/tournament_btb_ras": "3.4", "ch03_ilp/tage_predictor": "3.4",
    "ch03_ilp/prf_rename_ooo": "3.5", "ch03_ilp/scoreboard": "C.7", "ch03_ilp/tomasulo_rob": "3.6",
    "ch03_ilp/tomasulo_lsq": "3.7", "ch03_ilp/tomasulo_mem_spec_replay": "3.7", "ch03_ilp/tomasulo_spec": "3.8",
    "ch03_ilp/superscalar_dual_issue": "3.9", "ch03_ilp/smt_multithread_core": "3.11",
    "ch03_ilp/spectre_transient_demo": "3.12",
    "ch04_dlp/vector_lanes": "4.2", "ch04_dlp/vector_chaining": "4.2", "ch04_dlp/vector_bank_gather_strip": "4.2",
    "ch04_dlp/simd_alu": "4.3", "ch04_dlp/simd_pack_shuffle": "4.3", "ch04_dlp/simt_core": "4.4",
    "ch04_dlp/simt_coalesce_bankconflict": "4.4", "ch04_dlp/python": "4.5",
    "ch05_tlp/mesi_snoopy": "5.3", "ch05_tlp/moesi_false_sharing": "5.3",
    "ch05_tlp/split_bus_transient_msi": "I.7", "ch05_tlp/directory_msi": "5.4",
    "ch05_tlp/directory_limited_evict": "5.4", "ch05_tlp/spinlock_atomic": "5.5",
    "ch05_tlp/llsc_backoff_barrier": "5.5", "ch05_tlp/mcs_combining_barrier": "I.4",
    "ch05_tlp/consistency_litmus_tsosb": "5.6",
    "ch06_wsc/clos_ocs_fabric": "6.4",
    "ch07_dsa/conv2d_linebuffer": "7.3", "ch07_dsa/stencil_halo_2d": "7.3", "ch07_dsa/systolic_array": "7.4",
    "ch07_dsa/systolic_os_act_quant": "7.4", "ch07_dsa/tensor_core_sparse24_fp8": "7.5",
    "appA_isa/python": "A.5", "appA_isa/rvc_compressed_decoder": "A.7",
    "appC_pipelining/rv32i_pipeline5": "C.3", "appC_pipelining/mips_pipeline5": "C.3",
    "appC_pipelining/multicycle_microcode_baseline": "C.3", "appC_pipelining/rv32i_precise_exceptions": "C.4",
    "appC_pipelining/r4000_superpipeline8": "C.6",
    "appD_storage/hamming_secded": "D.3", "appD_storage/raid5_parity": "D.2",
    "appD_storage/raid6_p_q_chipkill": "D.2", "appD_storage/dma_split_bus_coherence": "2.5",
    "appD_storage/python": "D.5",
    "appE_embedded/dsp_qmac_circular_zoloop": "E.2",
    "appF_interconnect/rr_crossbar": "F.6", "appF_interconnect/omega_fat_tree_islip": "F.4",
    "appF_interconnect/mesh_router": "F.6", "appF_interconnect/vc_router": "F.6",
    "appF_interconnect/torus_dateline": "F.5", "appF_interconnect/west_first_adaptive_spec_vc": "F.5",
    "appH_vliw/vliw4": "3.9", "appH_vliw/vliw4_swpipe_pred_alat": "H.3",
    "appJ_arithmetic/carry_lookahead_adder": "J.8", "appJ_arithmetic/booth_multiplier": "J.9",
    "appJ_arithmetic/csa_wallace_skip_select": "J.9", "appJ_arithmetic/srt4_divider_fdiv": "J.9",
    "appJ_arithmetic/restoring_divider": "J.2", "appJ_arithmetic/ieee754_fpu_fma_bf16": "J.5",
}


def seventh_pages(path):
    """{chapter, appendix or section number: PDF page}, from the bookmarks."""
    reader = PdfReader(path)
    pages = {}

    def walk(items):
        for item in items:
            if isinstance(item, list):
                walk(item)
                continue
            match = re.match(r"([A-M]|\d+)(\.\d+)?\s", item.title)
            if match:
                key = match[1] + (match[2] or "")
                pages.setdefault(key, reader.get_destination_page_number(item) + 1)

    walk(reader.outline)
    return pages


def main():
    old = json.loads((ROOT / "data" / "textbook-pages.json").read_text(encoding="utf-8"))
    book = seventh_pages(ROOT / "textbooks" / SEVENTH)
    editions = [{**e, "type": "pdf"} for e in old["editions"]]
    editions.append({"label": "7th edition · 2027", "file": SEVENTH, "type": "pdf"})

    def earlier(doc):
        """Pages in editions 1-6; a guide without its own entry reads like its chapter."""
        key = old["aliases"].get(doc, doc)
        return old["pages"].get(key) or {"": old["pages"][doc.split("/")[0] + "/README.md"][""]}

    def entry(doc, section):
        found = earlier(doc)
        result = {anchor: [*pages, book[section]] for anchor, pages in found.items()}
        if "examples" in result:
            result["examples"][-1] = book["1.10"]
        return result

    guides = {p.parent.relative_to(ROOT).as_posix() for p in ROOT.glob("*/*/README.md")
              if p.parent.parent.name in GROUPS}
    assert guides == set(SEVENTH_SECTIONS), f"unmapped or stale guides: {guides ^ set(SEVENTH_SECTIONS)}"

    sections = {f"{g}/README.md": entry(f"{g}/README.md", s) for g, s in GROUPS.items()}
    sections |= {f"{g}/README.md": entry(f"{g}/README.md", s) for g, s in sorted(SEVENTH_SECTIONS.items())}
    tm.write(ROOT, editions, sections)


if __name__ == "__main__":
    main()
