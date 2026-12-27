@Library("Shared") _
pipeline {
    agent { label "vinod" }

    stages {
        stage('Cloning project from GitHub') {
            steps {
                git branch: "main",
                    url: "https://github.com/sidhantrajput1/application.git"
            }
        }

        stage('Build and Deploy Application') {
            steps {
                script {
                    docker_compose()
                }
            }
        }

        stage('Verify Deployment') {
            steps {
                sh '''
                    docker compose ps
                    docker ps
                '''
            }
        }
    }
}