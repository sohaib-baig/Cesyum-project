# Cesyum – Cloud-Native Time Tracking Platform

This repository contains the infrastructure and deployment setup for the **Cesyum web platform**, a cloud-native time tracking and analytics system built with a modern DevOps approach.

The system is designed for **performance, security, and fast deployments**, using Docker, GitHub Actions, AWS, and Nginx.

---

## 🏗️ Infrastructure Overview

![Infrastructure Diagram](./images/trackingSystem.jpg)


### High-level Architecture

- **Frontend**
  - Built with Next.js
  - Compiled into static assets
  - Served directly via **Nginx**
  - This reduced build and deployment time by **~30%**

- **Backend**
  - Node.js API
  - Containerized with Docker
  - Exposed internally via Nginx reverse proxy

- **Database**
  - **Amazon Aurora PostgreSQL**
  - Deployed in a **private subnet**
  - Only accessible from backend services
  - Enforces **SSL-only connections**

- **CI/CD**
  - GitHub Actions pipeline
  - Builds Docker images
  - Pushes images to **Amazon ECR**
  - EC2 pulls and deploys latest images automatically

---

## 🚀 Key Features

- Frontend static serving via **Nginx**
- Dockerized frontend and backend
- Automated CI/CD with GitHub Actions
- Secure reverse proxy with **SSL/TLS**
- Database isolated in private subnet
- SSL-enforced PostgreSQL connections
- Faster deployments and smaller runtime images

---

## 🔁 Deployment Flow

1. Developer pushes code to the **GitHub repository**
2. **GitHub Actions** pipeline is triggered
3. Pipeline:
   - Builds frontend and backend Docker images
   - Tags and pushes images to **Amazon ECR**
4. **EC2 instance**:
   - Pulls latest images from ECR
   - Stops old containers
   - Runs new containers
5. **Nginx**:
   - Serves frontend static files
   - Proxies `/api` requests to backend
   - Terminates SSL/TLS traffic

---

## 🔐 Security & Networking

- All public traffic goes through **Nginx**
- HTTPS enabled using **TLS certificates**
- Backend is not publicly exposed
- Database runs in a **private subnet**
- Aurora PostgreSQL accepts **only SSL-certified traffic**
- RDS CA certificate is used by backend for secure DB connection

---

## 🐳 Docker Setup

### Frontend
- Multi-stage Docker build
- Static assets served by Nginx
- Smaller image size
- Faster startup time

### Backend
- Node.js Alpine image
- Environment variables injected at runtime
- Secure database connection using SSL

---

## ⚙️ CI/CD Pipeline

- **GitHub Actions**
- One-click deployment on push
- ECR used as container registry
- Automatic deployment to EC2
- Optional Docker cleanup to save disk space

---

## ☁️ AWS Services Used

- Amazon EC2
- Amazon ECR
- Amazon Aurora PostgreSQL
- Amazon S3 (backups and storage)
- IAM
- VPC (public and private subnets)

All services are deployed in the **EU region**.

---

## 📈 Optimization Result

- Frontend static serving via Nginx
- Reduced image size and build time
- **~30% faster deployment time**
- Improved runtime performance

---

## 📌 Notes

- This repository focuses on **infrastructure, deployment, and DevOps automation**
- Application code is containerized and environment-agnostic
- Designed for production-grade security and scalability

---

## 👨‍💻 Author

Built and deployed with a DevOps-first mindset, focusing on automation, security, and performance.

---

