# The console, on this machine

The object below is a vault service run on this machine: `python3 local_serve.py --seed` in `aws_oa/_doc_page_vault` serves one in memory at `http://127.0.0.1:45198`, with a vault of sample doc pages (one mounted by two workspaces, one archived, one in the trash), two workspaces mounting them and a snapshot in it. Nobody signs in to it. While it does not run, the console says that the service was not reached.

The same object provides the portal **Vault**: the switcher at the top left of the page opens it in the whole window.

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w6w6b48f84m
mode: console
```
