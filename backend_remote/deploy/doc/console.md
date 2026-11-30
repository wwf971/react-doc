# The console, on this machine

The object below is a deployment service run on this machine: `python3 local_serve.py --seed` in `aws_oa/_doc_page_deploy` serves one in memory at `http://127.0.0.1:45203`, with the vault service and the code service it stands on beside it. It starts with two environments, a deployment built and placed at a target anybody sees, a second deployment not built yet, a second target that shows nothing, a domain with one address, and a [product](../../product/doc/README.md), **Site app**: the first deployment as its entry part, the role `product-site`, two ways in (`join` registers under the sign-up policy `site`, `signin` signs in), placed at a target of its own. The service of this machine is told two sign-up policies (`site`, `beta`), so the check of a product has some to pick among. Nobody signs in to it. While it does not run, the console says that the service was not reached.

The same object provides the portal **Deploy**: the switcher at the top left of the page opens it in the whole window.

<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w6ws8jlmwm9
mode: console
```
