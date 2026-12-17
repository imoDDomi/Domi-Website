# Station 05 · Homelab

Open [index.html](index.html) locally from a checkout. Switch between **Hardware**, **Software** and **Services**, then select **Robot storyboard** to see the proposed motion. The other station links open the public portfolio.

![An overhead gantry, a five-axis arm, two NAS systems and a custom PC](station.webp)

The proposal extends the rail one bay beyond Skills and moves Contact to 06. The camera follows the carriage into the new bay, arcs with the arm and settles at drive height.

![The gantry deposits the tray, the robot picks it up and the drive slides into the NAS](sequence.webp)

1. The gantry sets the tray on locating stops, releases it and retracts clear of the arm.
2. The robot grips the tray, lifts it level and turns toward the open bay.
3. The final approach is straight. Once the arm clears the bay, the drive LED lights up and the service list appears.

For the eventual 3D version, reuse the line's speed and acceleration limits for the gantry. Give the arm its own joint limits and a fixed tray orientation. Scrolling should move the camera independently of the transfer cycle.

This static preview uses AI-generated concept art based on the portfolio's gantry render. Hardware specifications and services are examples. It makes no requests to the home network and stays outside the production build.
