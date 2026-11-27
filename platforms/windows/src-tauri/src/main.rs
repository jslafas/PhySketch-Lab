// Without this, a release build would open a console window next to the program.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    physketch_lib::run()
}
