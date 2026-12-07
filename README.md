# CI/CD deployment to Kali Linux in VMware

This is a small Node.js demonstration application. It is **not the Nurah HTML/CSS website**. It demonstrates the deployment pipeline with Docker and GitHub Actions on a Kali Linux virtual machine running in VMware.

## Architecture

```text
Developer laptop
   |
   | git push to main
   v
GitHub repository
   |
   +--> CI Pipeline (GitHub-hosted runner)
   |      1. Checkout code
   |      2. Set up Node.js 22
   |      3. Run unit tests
   |      4. Build Docker image
   |      5. Push image to Docker Hub (commit SHA + latest)
   |
   +--> CD Pipeline (self-hosted runner inside Kali VM)
          1. Wait for successful CI on a push to main
          2. Pull image for that exact commit
          3. Replace the old container
          4. Verify http://127.0.0.1:8080

Windows browser --> Kali VM IP:8080 --> Docker container port 3000
```

The Kali VM must be powered on, connected to the internet, and the self-hosted runner must be online for automatic deployment. The CD workflow runs Docker directly inside Kali; it does not SSH into the VM.

## Project structure

```text
vmware-kali-cicd/
├── .dockerignore
├── .gitignore
├── Dockerfile
├── README.md
├── app.js
├── package.json
├── test/
│   └── app.test.js
└── .github/
    └── workflows/
        ├── ci.yml
        └── cd.yml
```

## 1. Requirements

- Windows laptop with VMware Workstation.
- Kali Linux VM (64-bit) with internet access.
- GitHub account and a repository.
- Docker Hub account.
- Docker Engine installed in Kali.
- VMware networking configured so the Windows host can reach the Kali VM.

Use a **private GitHub repository** for a self-hosted runner. Do not run untrusted pull-request code on a self-hosted machine. A self-hosted runner has access to the VM and Docker daemon.

## 2. Install and start Docker in Kali

In Kali terminal:

```bash
sudo apt update
sudo apt install -y docker.io git curl
sudo systemctl enable --now docker
```

Check Docker:

```bash
sudo docker --version
sudo docker run --rm hello-world
```

Allow your normal Kali login user to run Docker:

```bash
sudo usermod -aG docker "$USER"
```

Log out of Kali and log back in (or reboot). Then check:

```bash
groups
docker ps
```

The `docker` group should appear in `groups`, and `docker ps` should work without `sudo`. Membership in the Docker group effectively grants root-level control of the VM. Only use this with a trusted account and trusted repository.

## 3. Test the project locally in Kali

Clone your repository after you push it, then enter the project folder:

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPOSITORY.git
cd YOUR_REPOSITORY
```

Run the test:

```bash
sudo apt install -y nodejs npm
npm test
```

Build and run a local test image:

```bash
docker build -t vmware-kali-cicd-demo:local .
docker run -d --name vmware-kali-test -p 8080:3000 vmware-kali-cicd-demo:local
curl http://localhost:8080
```

Expected response:

```text
Hello Students! CI/CD deployment is working on my Kali Linux VMware machine.
```

Stop and remove the test container before the automated workflow uses that container name:

```bash
docker rm -f vmware-kali-test
```

## 4. Create a Docker Hub repository and token

1. Sign in at https://hub.docker.com/.
2. Create a repository named `vmware-kali-cicd-demo`.
3. Create a Docker Hub access token with Read & Write permission.
4. Keep the token private. Do not place it in source code or commit it to Git.

The workflows expect the Docker Hub repository name to be exactly `vmware-kali-cicd-demo`.

## 5. Push this project to GitHub

Create a new **private** GitHub repository. For example, name it `vmware-kali-cicd`.

From the extracted project directory on your laptop:

```bash
git init
git branch -M main
git add .
git commit -m "Add Docker and CI CD deployment for Kali VMware"
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/vmware-kali-cicd.git
git push -u origin main
```

Replace `YOUR_GITHUB_USERNAME` with your GitHub username. If the repository already has a remote, inspect it with `git remote -v` rather than adding a second `origin`.

## 6. Add GitHub Actions secrets

In the GitHub repository, open:

**Settings → Secrets and variables → Actions → New repository secret**

Add exactly these two repository secrets:

| Secret name | Value |
|---|---|
| `DOCKERHUB_USERNAME` | Your Docker Hub username |
| `DOCKERHUB_TOKEN` | Your Docker Hub access token |

Do not paste the token into YAML, README, or terminal commands that may be saved in shell history.

## 7. Register Kali as a self-hosted GitHub Actions runner

1. In the GitHub repository, open **Settings → Actions → Runners**.
2. Click **New self-hosted runner**.
3. Select **Linux** and **x64**.
4. GitHub will show commands for downloading the current runner package, checking its hash, extracting it, and configuring it. Run the commands shown on that page in Kali. Use the actual URL and temporary token displayed by GitHub; do not reuse an expired token.

Typical directory and configuration sequence:

```bash
mkdir -p ~/actions-runner
cd ~/actions-runner
```

Then run GitHub's displayed download/extract commands, followed by its displayed `./config.sh` command. When prompted, a runner name such as `kali-vmware-runner` is suitable. Accept the default labels (`self-hosted`, `linux`, `x64`) because the CD workflow targets those labels.

To test interactively:

```bash
./run.sh
```

The terminal should report that it is connected and listening for jobs. Confirm the runner appears **Online** in GitHub.

### Install runner as a service

Stop the interactive runner with `Ctrl+C`, then:

```bash
cd ~/actions-runner
sudo ./svc.sh install
sudo ./svc.sh start
sudo ./svc.sh status
```

The service runs under the account selected during runner configuration. That account must be able to run Docker without `sudo`. If you added the account to the Docker group after configuring the runner, restart the service after logging out/in or rebooting:

```bash
sudo ./svc.sh stop
sudo ./svc.sh start
```

Do not run a self-hosted runner for an untrusted public repository. A runner should be dedicated to trusted deployment work.

## 8. How CI works

`.github/workflows/ci.yml` runs on pushes and pull requests targeting `main`.

- Checks out the source.
- Sets up Node.js 22.
- Runs `npm test`.
- For pushes to `main`, logs in to Docker Hub, builds the Docker image, and publishes it with both the commit SHA and `latest` tags.
- For pull requests, tests run but no image is published.

Check the **Actions** tab in GitHub. A successful CI run should be green. Check Docker Hub to confirm that the image tags were published.

## 9. How CD works

`.github/workflows/cd.yml` starts after the workflow named `CI Pipeline` completes. It deploys only when CI succeeded for a push to `main`.

The job runs on the self-hosted Kali runner. It logs in to Docker Hub, pulls the image for the exact commit SHA, replaces the old container, and checks the application response.

The container is started with:

```bash
docker run -d \
  --name vmware-kali-cicd-demo \
  --restart unless-stopped \
  -p 8080:3000 \
  YOUR_DOCKERHUB_USERNAME/vmware-kali-cicd-demo:IMAGE_TAG
```

The workflow handles this command automatically. You do not need to run it manually after CI succeeds.

## 10. Find the Kali VM IP address

In Kali:

```bash
hostname -I
```

For example, if the VM address is `192.168.116.128`, try this from the Windows host browser:

```text
http://192.168.116.128:8080
```

Use the actual address shown by your VM. Do not assume the example IP is yours.

If the Windows host cannot reach the VM IP:

- Check the VM's network adapter in VMware.
- NAT (VMnet8) or Bridged networking can be used.
- Confirm the Windows host and VM have network connectivity.
- Check Kali firewall rules if a firewall is enabled.

For VMware NAT, you can configure a TCP port-forwarding rule in **VMware Workstation → Edit → Virtual Network Editor → VMnet8 → NAT Settings → Port Forwarding**:

| Setting | Value |
|---|---|
| Host port | `8080` |
| Protocol | TCP |
| Virtual machine IP | Your Kali VM IP |
| Virtual machine port | `8080` |

Then use `http://localhost:8080` on Windows. Avoid forwarding this demo service to the public internet.

## 11. Verify deployment in Kali

```bash
docker ps
docker logs vmware-kali-cicd-demo
curl -i http://localhost:8080
```

Then open the browser on Windows using the VM IP and port 8080 (or `http://localhost:8080` if you configured VMware NAT port forwarding).

## 12. Test automatic deployment

Change the text returned by `getMessage()` in `app.js`, then commit and push:

```bash
git add app.js
git commit -m "Update application message"
git push origin main
```

Expected sequence:

1. GitHub starts the CI Pipeline.
2. Unit tests pass.
3. CI builds and publishes a new image tagged with the commit SHA.
4. CD starts after successful CI.
5. The Kali self-hosted runner pulls the new image and replaces the container.
6. Refresh the browser to see the updated message.

## Troubleshooting

### Runner is offline

```bash
cd ~/actions-runner
sudo ./svc.sh status
```

Check Kali internet access and the runner service logs/status. The VM must be powered on.

### Docker permission denied

```bash
groups
docker ps
```

Log out and back in after adding the runner account to the `docker` group. Restart the runner service.

### CI cannot push to Docker Hub

Check that the GitHub secrets are named exactly `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`, and that the token has Read & Write permission.

### CD cannot find a runner

Confirm the runner is **Online** and has the default labels `self-hosted`, `linux`, and `x64`.

### Website does not open

```bash
docker ps
docker logs vmware-kali-cicd-demo
curl -i http://127.0.0.1:8080
hostname -I
```

If curl works inside Kali but not from Windows, investigate VMware networking, NAT forwarding, and firewall settings.

## Important limitations

- This demo is a Node.js text-response application, not the Nurah storefront.
- The VM must be on and connected to the internet for automatic deployment.
- The workflow replaces the old container before verifying the new one; a short interruption is possible, and it does not implement automatic rollback.
- This is intended for a classroom/lab environment, not as a hardened public production deployment.
