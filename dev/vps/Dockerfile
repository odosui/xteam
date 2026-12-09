# A stand-in for a fresh VPS: Ubuntu with systemd as PID 1 and an SSH server,
# and nothing else. The hub must not be able to tell it from a rented box, so
# nothing xteam needs is installed here: setup does that over SSH, the same
# way it would anywhere.
FROM ubuntu:24.04

ENV container=docker DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      systemd systemd-sysv dbus openssh-server ca-certificates curl sudo iproute2 \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh \
 # key-only root login, as a provider's image would have it
 && printf 'PermitRootLogin prohibit-password\nPasswordAuthentication no\n' \
      > /etc/ssh/sshd_config.d/10-vps.conf \
 # units that have nothing to do in a container and only slow the boot
 && systemctl mask systemd-udevd.service systemd-udev-trigger.service \
      systemd-resolved.service getty@tty1.service console-getty.service \
 && systemctl enable ssh.service

STOPSIGNAL SIGRTMIN+3
EXPOSE 22
CMD ["/sbin/init"]
