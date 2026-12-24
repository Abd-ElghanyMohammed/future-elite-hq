# Vendored greeter runtime and store

Copied byte for byte from the handoff package, and laid out the way that
package is laid out: the runtime, the store and `audio/` sit at this folder's
root, because the runtime resolves a row's clip relative to its own root. Move
the clips and every row stops being servable, silently.

If a file's sha256 stops matching, the copy has drifted from what its author
shipped, and `tests/test_greeter_store.py` fails the build.

| file | sha256 |
| --- | --- |
| runtime/answers.py | e7da9f48a555d9ac097c6e5ee3625cc2c7bb9df6e73dcdf96334425a91e41bd9 |
| runtime/prompt.py | 758106d182f7d29af53157a5c109389e4ad5c0e2958462d80b7c7eca38e72000 |
| runtime/service.py | 47aafe361cbb6773ee0cfa305472f6a0d91967e1e2af52ff4acde86a57757dab |
| runtime/service2.py | 510918cba928e1b57f360407586b3f6d490b5762ddb6ee2ad7fa9eb16eb20a17 |
| runtime/slots.py | d11bd9a482e6cac4aaa2dc5b3a358007f0c6d9cf1104f50c1f1dac4c7883f982 |
| greeter.db | adeefdc9cba6bebf3c538dcb81d5ebb27d9d66f14c1290515ca90505d4522f41 |

The clips are not hashed here: `index.tsv` carries a sha256 for every one of
them, and the test checks each file against its row.
