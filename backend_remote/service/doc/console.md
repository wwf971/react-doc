# The console, on this machine

The object below is a backend service subsystem run on this machine: `python3 local_serve.py --seed` in `aws_oa/_doc_page_service` serves one in memory at `http://127.0.0.1:45207`, with two example templates registered in it. Nobody signs in to it. While it does not run, the console says that the service was not reached.

The same object provides the portal **Services**: the switcher at the top left of the page opens it in the whole window.

This doc page also names the same subsystem as a **service backend** of its service layer (`.doc-page/service.yaml`: the backend `desk`, of the type `remote-service.subsystem` this package brings), and says it relies on two of the seeded templates. So the tab **Services** of the settings panel shows the type at work: the backend under Backends, and under Relies on whether the local account holds an instance of each ([service backends of a page](../../../main/doc_page_impl_service_dashboard.md#service-backends-of-a-page)).

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w7bpva4hvnq
mode: console
```
